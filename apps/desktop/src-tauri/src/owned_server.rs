//! Owned-child startup only. No port-owner lookup, shell utilities or HTTP polling.
use crate::native_control::{BootstrapView, LaunchAuthority};
use std::io::{Read, Write};
use std::net::TcpListener;
use std::process::{Child, ChildStderr, ChildStdout, Command, Stdio};
use std::time::{Duration, Instant};

const MAX_STARTUP_OUTPUT: usize = 256 * 1024;
const MAX_LINE: usize = 8192;
const READY_PREFIX: &[u8] = b"MYTHX_NATIVE_READY_V2 ";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Failure {
    PortUnavailable,
    Spawn,
    Proof,
    OutputLimit,
    Deadline,
    Exited,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Starting,
    Ready,
}

/// Advisory early check; the child's real bind and pipe proof close the race.
pub fn check_port(port: u16) -> Result<(), Failure> {
    TcpListener::bind(("127.0.0.1", port))
        .map(drop)
        .map_err(|_| Failure::PortUnavailable)
}

enum Output {
    Stdout(Vec<u8>),
    Stderr(usize),
    ReadError,
}

struct Proof {
    expected: Vec<u8>,
    line: Vec<u8>,
    bytes: usize,
    ready: bool,
}

impl Proof {
    fn new(nonce: &str, pid: u32, port: u16) -> Self {
        Self {
            expected: format!("MYTHX_NATIVE_READY_V2 {nonce} {pid} {port}").into_bytes(),
            line: Vec::new(),
            bytes: 0,
            ready: false,
        }
    }

    fn consume(&mut self, output: Output) -> Result<(), Failure> {
        let size = match &output {
            Output::Stdout(bytes) => bytes.len(),
            Output::Stderr(size) => *size,
            Output::ReadError => return Err(Failure::Proof),
        };
        self.bytes = self.bytes.saturating_add(size);
        if self.bytes > MAX_STARTUP_OUTPUT {
            return Err(Failure::OutputLimit);
        }
        if let Output::Stdout(bytes) = output {
            for byte in bytes {
                if byte == b'\n' {
                    if self.line.starts_with(READY_PREFIX) {
                        if self.ready || self.line != self.expected {
                            return Err(Failure::Proof);
                        }
                        self.ready = true;
                    }
                    self.line.clear();
                } else {
                    if self.line.len() == MAX_LINE {
                        return Err(Failure::OutputLimit);
                    }
                    self.line.push(byte);
                }
            }
        }
        Ok(())
    }
}

pub struct OwnedServer {
    authority: Option<LaunchAuthority>,
    child: Child,
    stdout: ChildStdout,
    stderr: ChildStderr,
    proof: Proof,
    deadline: Instant,
    ready: bool,
    failure: Option<Failure>,
}

#[cfg(unix)]
fn nonblocking(pipe: &impl std::os::fd::AsRawFd) -> std::io::Result<()> {
    let fd = pipe.as_raw_fd();
    // SAFETY: fd is borrowed from a live owned pipe. fcntl does not take
    // ownership; platform constants and ABI come from libc, not hand-rolled FFI.
    let flags = unsafe { libc::fcntl(fd, libc::F_GETFL) };
    if flags < 0 || unsafe { libc::fcntl(fd, libc::F_SETFL, flags | libc::O_NONBLOCK) } < 0 {
        return Err(std::io::Error::last_os_error());
    }
    Ok(())
}

#[cfg(not(unix))]
fn nonblocking<T>(_pipe: &T) -> std::io::Result<()> {
    // macOS is the shipping desktop target. Do not silently fall back to
    // detached blocking readers on a platform without this implementation.
    Err(std::io::Error::new(
        std::io::ErrorKind::Unsupported,
        "Owned pipes require Unix",
    ))
}

impl OwnedServer {
    pub fn spawn(
        mut command: Command,
        authority: LaunchAuthority,
        port: u16,
        timeout: Duration,
    ) -> Result<Self, Failure> {
        if authority.nonce.len() != 64
            || !authority
                .nonce
                .bytes()
                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
        {
            return Err(Failure::Proof);
        }
        command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = command.spawn().map_err(|_| Failure::Spawn)?;
        // Piped handles are guaranteed by the command configuration above.
        let stdout = child.stdout.take().expect("configured piped stdout");
        let stderr = child.stderr.take().expect("configured piped stderr");
        let mut owned = Self {
            proof: Proof::new(&authority.nonce, child.id(), port),
            authority: Some(authority),
            child,
            stdout,
            stderr,
            deadline: Instant::now() + timeout,
            ready: false,
            failure: None,
        };
        nonblocking(&owned.stdout).map_err(|_| Failure::Spawn)?;
        nonblocking(&owned.stderr).map_err(|_| Failure::Spawn)?;
        let frame = owned
            .authority
            .as_ref()
            .ok_or(Failure::Proof)?
            .start_frame();
        owned
            .child
            .stdin
            .as_mut()
            .ok_or(Failure::Spawn)?
            .write_all(frame.as_bytes())
            .map_err(|_| Failure::Proof)?;
        // Retain the private stdin writer for this launch's entire lifetime.
        // Parent death/Drop closes it; the child revokes authority on EOF.
        Ok(owned)
    }

    /// Call under the same ownership lock immediately before navigation.
    pub fn poll(&mut self) -> Result<Status, Failure> {
        if let Some(failure) = self.failure {
            return Err(failure);
        }
        let result = self.poll_inner();
        if let Err(failure) = result {
            self.failure = Some(failure);
            self.authority.take();
            self.child.stdin.take();
        }
        result
    }

    pub fn bootstrap(&mut self) -> Result<BootstrapView, Failure> {
        if self.poll()? != Status::Ready {
            return Err(Failure::Proof);
        }
        self.authority
            .as_ref()
            .map(LaunchAuthority::view)
            .ok_or(Failure::Proof)
    }

    fn poll_inner(&mut self) -> Result<Status, Failure> {
        if self
            .child
            .try_wait()
            .map_err(|_| Failure::Exited)?
            .is_some()
        {
            return Err(Failure::Exited);
        }
        if !self.ready && Instant::now() >= self.deadline {
            return Err(Failure::Deadline);
        }
        // Direct nonblocking reads: no reader threads can outlive their owner if
        // a descendant inherits the write ends. Each stream gets bounded work.
        let mut bytes = [0u8; 4096];
        for _ in 0..64 {
            let mut received = false;
            for stdout in [true, false] {
                let read = if stdout {
                    self.stdout.read(&mut bytes)
                } else {
                    self.stderr.read(&mut bytes)
                };
                match read {
                    Ok(0) => return Err(Failure::Exited),
                    Ok(n) => {
                        received = true;
                        if !self.ready {
                            self.proof.consume(if stdout {
                                Output::Stdout(bytes[..n].to_vec())
                            } else {
                                Output::Stderr(n)
                            })?;
                        }
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {}
                    Err(error) if error.kind() == std::io::ErrorKind::Interrupted => {}
                    Err(_) => {
                        return self
                            .proof
                            .consume(Output::ReadError)
                            .map(|_| Status::Starting)
                    }
                }
            }
            if !received {
                break;
            }
        }
        if self
            .child
            .try_wait()
            .map_err(|_| Failure::Exited)?
            .is_some()
        {
            return Err(Failure::Exited);
        }
        if self.proof.ready {
            if !self.ready && Instant::now() >= self.deadline {
                return Err(Failure::Deadline);
            }
            self.ready = true;
        }
        Ok(if self.ready {
            Status::Ready
        } else {
            Status::Starting
        })
    }
}

impl Drop for OwnedServer {
    fn drop(&mut self) {
        self.authority.take();
        self.child.stdin.take();
        // Child::kill targets only this owned handle. Never infer ownership from a port/PID.
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    const NONCE: &str = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    #[test]
    fn occupied_port_is_preserved() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        assert_eq!(check_port(port), Err(Failure::PortUnavailable));
        assert!(std::net::TcpStream::connect(("127.0.0.1", port)).is_ok());
    }

    #[test]
    fn requires_exact_private_child_launch_and_port() {
        for record in [
            format!("MYTHX_NATIVE_READY_V2 {} 123 3571\n", "f".repeat(64)),
            format!("MYTHX_NATIVE_READY_V2 {NONCE} 124 3571\n"),
            format!("MYTHX_NATIVE_READY_V2 {NONCE} 123 3572\n"),
        ] {
            let mut proof = Proof::new(NONCE, 123, 3571);
            assert_eq!(
                proof.consume(Output::Stdout(record.into_bytes())),
                Err(Failure::Proof)
            );
        }
    }

    #[test]
    fn fragmented_proof_and_unrelated_logs() {
        let mut proof = Proof::new(NONCE, 123, 3571);
        let record = format!("some startup log\nMYTHX_NATIVE_READY_V2 {NONCE} 123 3571\n");
        for chunk in record.as_bytes().chunks(7) {
            proof.consume(Output::Stdout(chunk.to_vec())).unwrap();
        }
        assert!(proof.ready);
    }

    #[test]
    fn duplicate_and_oversized_records_fail_closed() {
        let mut proof = Proof::new(NONCE, 123, 3571);
        let record = format!("MYTHX_NATIVE_READY_V2 {NONCE} 123 3571\n");
        proof
            .consume(Output::Stdout(record.clone().into_bytes()))
            .unwrap();
        assert_eq!(
            proof.consume(Output::Stdout(record.into_bytes())),
            Err(Failure::Proof)
        );
        let mut proof = Proof::new(NONCE, 123, 3571);
        assert_eq!(
            proof.consume(Output::Stdout(vec![b'x'; MAX_LINE + 1])),
            Err(Failure::OutputLimit)
        );
    }

    #[test]
    fn aggregate_both_streams_and_reject_read_error() {
        let mut proof = Proof::new(NONCE, 123, 3571);
        proof.consume(Output::Stderr(MAX_STARTUP_OUTPUT)).unwrap();
        assert_eq!(
            proof.consume(Output::Stdout(vec![b'\n'])),
            Err(Failure::OutputLimit)
        );
        assert_eq!(
            Proof::new(NONCE, 123, 3571).consume(Output::ReadError),
            Err(Failure::Proof)
        );
    }

    fn fixture(mode: &str, port: u16, timeout: Duration) -> OwnedServer {
        // Only these explicit synthetic-test settings are read, never runtime.env.
        let runtime = std::env::var("MYTHX_TEST_RUNTIME").expect("absolute test runtime required");
        let fixture =
            std::env::var("MYTHX_TEST_FIXTURE").expect("bundled synthetic fixture required");
        assert!(std::path::Path::new(&runtime).is_absolute());
        let mut command = Command::new(runtime);
        command.env_clear().env("PATH", "/usr/bin:/bin").args([
            fixture,
            mode.to_string(),
            port.to_string(),
        ]);
        OwnedServer::spawn(command, LaunchAuthority::synthetic(NONCE), port, timeout).unwrap()
    }

    fn await_status(child: &mut OwnedServer) -> Result<Status, Failure> {
        let deadline = Instant::now() + Duration::from_secs(5);
        loop {
            match child.poll() {
                Ok(Status::Starting) if Instant::now() < deadline => {
                    std::thread::sleep(Duration::from_millis(5))
                }
                status => return status,
            }
        }
    }

    fn free_port() -> u16 {
        TcpListener::bind(("127.0.0.1", 0))
            .unwrap()
            .local_addr()
            .unwrap()
            .port()
    }

    #[test]
    fn real_child_proof_and_owned_cleanup_with_restricted_path() {
        let port = free_port();
        let mut child = fixture("ready", port, Duration::from_secs(3));
        assert_eq!(await_status(&mut child), Ok(Status::Ready));
        assert!(std::net::TcpStream::connect(("127.0.0.1", port)).is_ok());
        drop(child);
        assert!(check_port(port).is_ok());
    }

    #[test]
    fn real_bind_race_never_accepts_foreign_listener() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let port = listener.local_addr().unwrap().port();
        let mut child = fixture("ready", port, Duration::from_secs(3));
        assert_eq!(await_status(&mut child), Err(Failure::Exited));
        drop(child);
        assert!(std::net::TcpStream::connect(("127.0.0.1", port)).is_ok());
    }

    #[test]
    fn real_forged_proof_is_rejected_and_child_reaped() {
        let port = free_port();
        let mut child = fixture("forge", port, Duration::from_secs(3));
        assert_eq!(await_status(&mut child), Err(Failure::Proof));
        assert_eq!(child.poll(), Err(Failure::Proof));
        drop(child);
        assert!(check_port(port).is_ok());
    }

    #[test]
    fn real_child_death_before_or_after_proof_invalidates_navigation() {
        for mode in ["exit", "ready-exit"] {
            let mut child = fixture(mode, free_port(), Duration::from_secs(3));
            let deadline = Instant::now() + Duration::from_secs(3);
            while child.child.try_wait().unwrap().is_none() {
                assert!(Instant::now() < deadline, "synthetic child did not exit");
                std::thread::sleep(Duration::from_millis(5));
            }
            assert_eq!(child.poll(), Err(Failure::Exited));
        }
    }

    #[test]
    fn observed_exit_revokes_already_accepted_readiness() {
        let mut child = fixture("ready", free_port(), Duration::from_secs(3));
        assert_eq!(await_status(&mut child), Ok(Status::Ready));
        child.child.kill().unwrap();
        child.child.wait().unwrap();
        assert_eq!(child.poll(), Err(Failure::Exited));
        assert_eq!(child.poll(), Err(Failure::Exited));
    }

    #[test]
    fn parent_force_quit_closes_lifetime_pipe_and_releases_child_port() {
        let port = free_port();
        let mut child = fixture("ready", port, Duration::from_secs(3));
        assert!(child.bootstrap().is_err());
        assert_eq!(await_status(&mut child), Ok(Status::Ready));
        let view = serde_json::to_value(child.bootstrap().unwrap()).unwrap();
        assert_eq!(view["launchId"], "l".repeat(32));
        assert_eq!(view["capability"], "c".repeat(43));
        let mut connection = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
        connection
            .set_read_timeout(Some(Duration::from_secs(2)))
            .unwrap();
        connection.write_all(format!("POST /api/native/status HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nOrigin: http://127.0.0.1:{port}\r\nContent-Type: application/json\r\nx-mythx-native-capability: {}\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}", "c".repeat(43)).as_bytes()).unwrap();
        let mut response = String::new();
        connection.take(8192).read_to_string(&mut response).unwrap();
        assert!(response.starts_with("HTTP/1.1 200"));
        assert!(response.contains("\"nativeExecution\":\"disabled\""));
        assert!(!response.contains(&"c".repeat(43)));
        // Simulate the launcher's lifetime writer closing without killing the
        // child. Its actual V2 helper revokes and shuts down on EOF.
        child.child.stdin.take();
        let deadline = Instant::now() + Duration::from_secs(3);
        loop {
            if child.poll().is_err() {
                break;
            }
            assert!(
                Instant::now() < deadline,
                "synthetic child ignored lifetime EOF"
            );
            std::thread::sleep(Duration::from_millis(5));
        }
        assert!(child.bootstrap().is_err());
        let exit_deadline = Instant::now() + Duration::from_secs(1);
        while child.child.try_wait().unwrap().is_none() {
            assert!(
                Instant::now() < exit_deadline,
                "synthetic child closed its proof pipe but did not exit"
            );
            std::thread::sleep(Duration::from_millis(5));
        }
        // The child completed its bounded EOF shutdown. A new desktop launch
        // can bind normally without looking up or killing an arbitrary PID.
        assert!(check_port(port).is_ok());
    }

    #[test]
    fn parent_force_quit_terminates_child_while_startup_prepare_is_stuck() {
        let mut child = fixture("prepare-hang", free_port(), Duration::from_secs(5));
        let mut acknowledgment = Vec::new();
        let acknowledgment_deadline = Instant::now() + Duration::from_secs(2);
        while !acknowledgment.ends_with(b"\n") {
            let mut bytes = [0u8; 64];
            match child.stderr.read(&mut bytes) {
                Ok(0) => panic!("synthetic preparation exited before acknowledgment"),
                Ok(n) => acknowledgment.extend_from_slice(&bytes[..n]),
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {}
                Err(error) => panic!("synthetic acknowledgment failed: {error}"),
            }
            assert!(acknowledgment.len() <= 64);
            assert!(Instant::now() < acknowledgment_deadline);
            std::thread::sleep(Duration::from_millis(5));
        }
        assert_eq!(acknowledgment, b"SYNTHETIC_PREP_STARTED\n");
        child.child.stdin.take();
        let deadline = Instant::now() + Duration::from_secs(1);
        let status = loop {
            let status = child.poll();
            if status.is_err() {
                break status;
            }
            assert!(
                Instant::now() < deadline,
                "synthetic preparation retained orphan child"
            );
            std::thread::sleep(Duration::from_millis(5));
        };
        assert_eq!(status, Err(Failure::Exited));
        assert!(child.child.try_wait().unwrap().is_some());
        assert!(!child.ready);
        assert!(child.bootstrap().is_err());
    }

    #[test]
    fn real_deadline_and_startup_output_are_bounded() {
        let mut child = fixture("hang", free_port(), Duration::from_millis(100));
        assert_eq!(await_status(&mut child), Err(Failure::Deadline));
        drop(child);
        let mut child = fixture("flood", free_port(), Duration::from_secs(3));
        assert_eq!(await_status(&mut child), Err(Failure::OutputLimit));
    }

    #[cfg(unix)]
    #[test]
    fn inherited_descendant_pipes_do_not_retain_readers_or_block_cleanup() {
        use std::os::fd::AsFd;
        let mut child = fixture("inherit", free_port(), Duration::from_secs(3));
        // The test alone retains a duplicate observer to confirm the synthetic
        // descendant's bounded self-cleanup. Production retains no duplicates.
        let mut observer = std::fs::File::from(child.stdout.as_fd().try_clone_to_owned().unwrap());
        let deadline = Instant::now() + Duration::from_secs(3);
        while child.child.try_wait().unwrap().is_none() {
            assert!(Instant::now() < deadline, "synthetic parent did not exit");
            std::thread::sleep(Duration::from_millis(5));
        }
        let mut bytes = [0u8; 1];
        // Parent is reaped but an inherited writer still exists.
        assert_eq!(
            observer.read(&mut bytes).unwrap_err().kind(),
            std::io::ErrorKind::WouldBlock
        );
        assert_eq!(child.poll(), Err(Failure::Exited));
        let start = Instant::now();
        drop(child);
        assert!(start.elapsed() < Duration::from_millis(250));
        // No PID lookup/kill. The fixture's own descendant always self-exits.
        loop {
            match observer.read(&mut bytes) {
                Ok(0) => break,
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    assert!(
                        Instant::now() < deadline,
                        "synthetic descendant did not clean up"
                    );
                    std::thread::sleep(Duration::from_millis(5));
                }
                other => panic!("unexpected fixture pipe result: {other:?}"),
            }
        }
    }
}
