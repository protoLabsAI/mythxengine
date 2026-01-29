import { describe, it, expect } from "vitest";
import {
  createInitialGameTime,
  advanceGameTime,
  gameTimeToMinutes,
  compareGameTime,
  minutesUntil,
  formatDuration,
  type GameTime,
} from "../game/state.js";

describe("createInitialGameTime", () => {
  it("returns day 1 at 6:00 AM", () => {
    const time = createInitialGameTime();
    expect(time).toEqual({ day: 1, hour: 6, minute: 0 });
  });
});

describe("advanceGameTime", () => {
  it("advances minutes within the same hour", () => {
    const time: GameTime = { day: 1, hour: 10, minute: 15 };
    const result = advanceGameTime(time, 30);
    expect(result).toEqual({ day: 1, hour: 10, minute: 45 });
  });

  it("rolls over to the next hour", () => {
    const time: GameTime = { day: 1, hour: 10, minute: 45 };
    const result = advanceGameTime(time, 30);
    expect(result).toEqual({ day: 1, hour: 11, minute: 15 });
  });

  it("rolls over to the next day", () => {
    const time: GameTime = { day: 1, hour: 23, minute: 30 };
    const result = advanceGameTime(time, 60);
    expect(result).toEqual({ day: 2, hour: 0, minute: 30 });
  });

  it("handles multiple day advancement", () => {
    const time: GameTime = { day: 1, hour: 12, minute: 0 };
    const result = advanceGameTime(time, 60 * 24 * 2 + 30); // 2 days and 30 minutes
    expect(result).toEqual({ day: 3, hour: 12, minute: 30 });
  });

  it("handles exactly 24 hours", () => {
    const time: GameTime = { day: 1, hour: 6, minute: 0 };
    const result = advanceGameTime(time, 60 * 24);
    expect(result).toEqual({ day: 2, hour: 6, minute: 0 });
  });

  it("handles midnight edge case", () => {
    const time: GameTime = { day: 1, hour: 23, minute: 59 };
    const result = advanceGameTime(time, 1);
    expect(result).toEqual({ day: 2, hour: 0, minute: 0 });
  });
});

describe("gameTimeToMinutes", () => {
  it("converts day 1 6:00 AM to minutes", () => {
    const time: GameTime = { day: 1, hour: 6, minute: 0 };
    expect(gameTimeToMinutes(time)).toBe(6 * 60);
  });

  it("converts day 2 midnight to minutes", () => {
    const time: GameTime = { day: 2, hour: 0, minute: 0 };
    expect(gameTimeToMinutes(time)).toBe(24 * 60);
  });

  it("converts complex time correctly", () => {
    const time: GameTime = { day: 3, hour: 14, minute: 30 };
    // (3-1) * 24 * 60 + 14 * 60 + 30 = 2880 + 840 + 30 = 3750
    expect(gameTimeToMinutes(time)).toBe(3750);
  });
});

describe("compareGameTime", () => {
  it("returns negative when a < b", () => {
    const a: GameTime = { day: 1, hour: 10, minute: 0 };
    const b: GameTime = { day: 1, hour: 11, minute: 0 };
    expect(compareGameTime(a, b)).toBeLessThan(0);
  });

  it("returns positive when a > b", () => {
    const a: GameTime = { day: 2, hour: 10, minute: 0 };
    const b: GameTime = { day: 1, hour: 10, minute: 0 };
    expect(compareGameTime(a, b)).toBeGreaterThan(0);
  });

  it("returns zero when equal", () => {
    const a: GameTime = { day: 1, hour: 10, minute: 30 };
    const b: GameTime = { day: 1, hour: 10, minute: 30 };
    expect(compareGameTime(a, b)).toBe(0);
  });

  it("compares across days correctly", () => {
    const a: GameTime = { day: 1, hour: 23, minute: 59 };
    const b: GameTime = { day: 2, hour: 0, minute: 0 };
    expect(compareGameTime(a, b)).toBeLessThan(0);
  });
});

describe("minutesUntil", () => {
  it("calculates positive difference", () => {
    const current: GameTime = { day: 1, hour: 10, minute: 0 };
    const target: GameTime = { day: 1, hour: 11, minute: 30 };
    expect(minutesUntil(current, target)).toBe(90);
  });

  it("returns negative when target is in the past", () => {
    const current: GameTime = { day: 1, hour: 12, minute: 0 };
    const target: GameTime = { day: 1, hour: 10, minute: 0 };
    expect(minutesUntil(current, target)).toBe(-120);
  });

  it("calculates across days", () => {
    const current: GameTime = { day: 1, hour: 22, minute: 0 };
    const target: GameTime = { day: 2, hour: 2, minute: 0 };
    expect(minutesUntil(current, target)).toBe(240);
  });

  it("returns zero when times are equal", () => {
    const time: GameTime = { day: 1, hour: 10, minute: 30 };
    expect(minutesUntil(time, time)).toBe(0);
  });
});

describe("formatDuration", () => {
  it("formats expired", () => {
    expect(formatDuration(-1)).toBe("expired");
    expect(formatDuration(-100)).toBe("expired");
  });

  it("formats now", () => {
    expect(formatDuration(0)).toBe("now");
  });

  it("formats minutes only", () => {
    expect(formatDuration(30)).toBe("30 minutes");
    expect(formatDuration(1)).toBe("1 minute");
  });

  it("formats hours only", () => {
    expect(formatDuration(60)).toBe("1 hour");
    expect(formatDuration(120)).toBe("2 hours");
  });

  it("formats hours and minutes", () => {
    expect(formatDuration(90)).toBe("1 hour 30 minutes");
    expect(formatDuration(150)).toBe("2 hours 30 minutes");
    expect(formatDuration(61)).toBe("1 hour 1 minute");
  });

  it("handles large durations", () => {
    expect(formatDuration(24 * 60)).toBe("24 hours");
    expect(formatDuration(25 * 60 + 15)).toBe("25 hours 15 minutes");
  });
});
