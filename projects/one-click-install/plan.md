 One-Click Desktop Distribution Plan                                                                                                         
                                                                                                                                             
 Goal                                                                                                                                        
                                                                                                                                             
 Package RPG MCP as a one-click installable desktop app with licensing for macOS, Windows, and Linux.                                        
                                                                                                                                             
 Deliverable                                                                                                                                 
                                                                                                                                             
 Create /projects/app-delivery/ with:                                                                                                        
 - README.md - Overview and architecture                                                                                                     
 - phase-1-sqlite-migration.md                                                                                                               
 - phase-2-electron-shell.md                                                                                                                 
 - phase-3-licensing.md                                                                                                                      
 - phase-4-build-pipeline.md                                                                                                                 
 - phase-5-auto-updates.md                                                                                                                   
                                                                                                                                             
 Architecture Decision                                                                                                                       
                                                                                                                                             
 Electron + SQLite + Keygen.sh                                                                                                               
 ┌──────────────────┬─────────────────────────────┬────────────────────────────────────────────────────────────────────────────────────────┐ 
 │    Component     │           Choice            │                                       Rationale                                        │ 
 ├──────────────────┼─────────────────────────────┼────────────────────────────────────────────────────────────────────────────────────────┤ 
 │ Desktop          │ Electron                    │ Native Node.js - your custom server.ts, PayloadCMS, and LangGraph all run without      │ 
 │ Framework        │                             │ modification                                                                           │ 
 ├──────────────────┼─────────────────────────────┼────────────────────────────────────────────────────────────────────────────────────────┤ 
 │ Database         │ SQLite (migrate from        │ Single file, no daemon, PayloadCMS has official adapter                                │ 
 │                  │ MongoDB)                    │                                                                                        │ 
 ├──────────────────┼─────────────────────────────┼────────────────────────────────────────────────────────────────────────────────────────┤ 
 │ Licensing        │ Keygen.sh                   │ SaaS ($49-299/mo), handles machine limits, offline validation, zero maintenance        │ 
 ├──────────────────┼─────────────────────────────┼────────────────────────────────────────────────────────────────────────────────────────┤ 
 │ Updates          │ electron-updater            │ GitHub Releases with delta updates                                                     │ 
 └──────────────────┴─────────────────────────────┴────────────────────────────────────────────────────────────────────────────────────────┘ 
 Why Not Alternatives?                                                                                                                       
                                                                                                                                             
 - Tauri: Smaller binaries but requires running Node.js as sidecar processes, complex IPC                                                    
 - Keep MongoDB: Requires bundling 700MB+ MongoDB daemon, complex startup                                                                    
 - Self-hosted licensing: 2-4 weeks dev + ongoing server maintenance                                                                         
                                                                                                                                             
 ---                                                                                                                                         
 Implementation Phases                                                                                                                       
                                                                                                                                             
 Phase 1: SQLite Migration (1-2 weeks)                                                                                                       
                                                                                                                                             
 Files to modify:                                                                                                                            
 - apps/web/src/payload.config.ts - Switch adapter                                                                                           
 - apps/web/package.json - Add SQLite dependency                                                                                             
                                                                                                                                             
 // payload.config.ts change                                                                                                                 
 import { sqliteAdapter } from '@payloadcms/db-sqlite'                                                                                       
                                                                                                                                             
 db: sqliteAdapter({                                                                                                                         
   client: { url: 'file:./data/rpg-mcp.db' },                                                                                                
 }),                                                                                                                                         
                                                                                                                                             
 Tasks:                                                                                                                                      
 1. Add @payloadcms/db-sqlite dependency                                                                                                     
 2. Create environment-based adapter switching (SQLite for desktop, MongoDB for web)                                                         
 3. Test all 6 collections (Users, Sessions, Characters, Worlds, Messages, Media)                                                            
 4. Create MongoDB → SQLite migration script                                                                                                 
                                                                                                                                             
 ---                                                                                                                                         
 Phase 2: Electron Shell (2-3 weeks)                                                                                                         
                                                                                                                                             
 New package: apps/desktop/                                                                                                                  
                                                                                                                                             
 apps/desktop/                                                                                                                               
 ├── package.json                                                                                                                            
 ├── electron-builder.yml                                                                                                                    
 ├── electron-main/                                                                                                                          
 │   ├── main.ts           # Entry point, process orchestration                                                                              
 │   ├── preload.ts        # Secure IPC bridge                                                                                               
 │   └── services/                                                                                                                           
 │       ├── next-server.ts    # Spawn/manage Next.js                                                                                        
 │       ├── langgraph.ts      # Spawn/manage agent server                                                                                   
 │       └── database.ts       # SQLite initialization                                                                                       
 ├── licensing/                                                                                                                              
 │   └── keygen.ts         # License validation                                                                                              
 └── resources/            # Bundled app builds                                                                                              
                                                                                                                                             
 Startup sequence:                                                                                                                           
 1. Validate license (offline-first with 7-day cache)                                                                                        
 2. Initialize SQLite database                                                                                                               
 3. Start Next.js server (port 3000)                                                                                                         
 4. Start LangGraph server (port 8123)                                                                                                       
 5. Wait for health checks                                                                                                                   
 6. Open BrowserWindow → localhost:3000                                                                                                      
                                                                                                                                             
 ---                                                                                                                                         
 Phase 3: Licensing (1-2 weeks)                                                                                                              
                                                                                                                                             
 Keygen.sh setup:                                                                                                                            
 - Create account and product                                                                                                                
 - Define policy: X machines per license                                                                                                     
 - Set up webhook from payment provider (Gumroad/LemonSqueezy)                                                                               
                                                                                                                                             
 Implementation:                                                                                                                             
 // Machine fingerprinting                                                                                                                   
 const fingerprint = hash([                                                                                                                  
   machineIdSync(),  // Hardware UUID                                                                                                        
   platform(),       // OS                                                                                                                   
   arch(),          // Architecture                                                                                                          
   hostname(),      // Machine name                                                                                                          
 ])                                                                                                                                          
                                                                                                                                             
 // Validation flow                                                                                                                          
 1. Try online validation → cache offline token (7 days)                                                                                     
 2. If offline → verify cached token signature                                                                                               
 3. If invalid/expired → show activation window                                                                                              
                                                                                                                                             
 UI: License activation window before app loads                                                                                              
                                                                                                                                             
 ---                                                                                                                                         
 Phase 4: Build Pipeline (1 week)                                                                                                            
                                                                                                                                             
 electron-builder.yml:                                                                                                                       
 appId: com.rpgmcp.desktop                                                                                                                   
 productName: RPG MCP                                                                                                                        
                                                                                                                                             
 publish:                                                                                                                                    
   provider: github                                                                                                                          
                                                                                                                                             
 mac:                                                                                                                                        
   target: [dmg, zip]                                                                                                                        
   arch: [x64, arm64]                                                                                                                        
   hardenedRuntime: true                                                                                                                     
   # Requires: Apple Developer ID ($99/yr)                                                                                                   
                                                                                                                                             
 win:                                                                                                                                        
   target: nsis                                                                                                                              
   arch: [x64]                                                                                                                               
   # Requires: EV Code Signing cert (~$400/yr)                                                                                               
                                                                                                                                             
 linux:                                                                                                                                      
   target: [AppImage, deb]                                                                                                                   
   arch: [x64]                                                                                                                               
                                                                                                                                             
 GitHub Actions: Cross-platform matrix build on tag push                                                                                     
                                                                                                                                             
 ---                                                                                                                                         
 Phase 5: Auto-Updates (3-5 days)                                                                                                            
                                                                                                                                             
 - electron-updater checks GitHub Releases every 4 hours                                                                                     
 - Delta updates (5-20MB vs 150MB full)                                                                                                      
 - "Update available" notification → download → restart to install                                                                           
                                                                                                                                             
 ---                                                                                                                                         
 Final Package Structure                                                                                                                     
                                                                                                                                             
 rpg-mcp/                                                                                                                                    
 ├── apps/                                                                                                                                   
 │   ├── web/          # Next.js (unchanged, dual MongoDB/SQLite)                                                                            
 │   ├── agent/        # LangGraph (unchanged)                                                                                               
 │   └── desktop/      # NEW: Electron wrapper                                                                                               
 ├── packages/         # Unchanged                                                                                                           
 └── ...                                                                                                                                     
                                                                                                                                             
 Binary Sizes (Approximate)                                                                                                                  
 ┌──────────────────┬────────┐                                                                                                               
 │     Platform     │  Size  │                                                                                                               
 ├──────────────────┼────────┤                                                                                                               
 │ macOS (x64)      │ ~150MB │                                                                                                               
 ├──────────────────┼────────┤                                                                                                               
 │ macOS (arm64)    │ ~150MB │                                                                                                               
 ├──────────────────┼────────┤                                                                                                               
 │ Windows (x64)    │ ~160MB │                                                                                                               
 ├──────────────────┼────────┤                                                                                                               
 │ Linux (AppImage) │ ~170MB │                                                                                                               
 └──────────────────┴────────┘                                                                                                               
 ---                                                                                                                                         
 Costs                                                                                                                                       
 ┌─────────────────┬───────────────────────────────────┐                                                                                     
 │      Item       │               Cost                │                                                                                     
 ├─────────────────┼───────────────────────────────────┤                                                                                     
 │ Keygen.sh       │ $49-299/month                     │                                                                                     
 ├─────────────────┼───────────────────────────────────┤                                                                                     
 │ Apple Developer │ $99/year                          │                                                                                     
 ├─────────────────┼───────────────────────────────────┤                                                                                     
 │ Windows EV Cert │ ~$400/year                        │                                                                                     
 ├─────────────────┼───────────────────────────────────┤                                                                                     
 │ GitHub Actions  │ Free (public) or included in plan │                                                                                     
 └─────────────────┴───────────────────────────────────┘                                                                                     
 ---                                                                                                                                         
 Verification                                                                                                                                
                                                                                                                                             
 1. SQLite migration: Run existing test suite, verify all CRUD operations                                                                    
 2. Electron build: pnpm build produces working installers for all platforms                                                                 
 3. Licensing: Activate/deactivate on multiple machines, verify limit enforcement                                                            
 4. Updates: Tag release, verify existing install detects and applies update                                                                 
 5. End-to-end: Fresh install on clean machine, activate license, run full game session                                                      
                                                                                                                                             
 ---                                                                                                                                         
 Open Questions                                                                                                                              
                                                                                                                                             
 1. Payment provider: Gumroad, LemonSqueezy, or Stripe direct?                                                                               
 2. Machine limit: How many machines per license? (Common: 2-3)                                                                              
 3. Offline window: 7 days before requiring reconnection? More/less?                                                                         
 4. Beta channel: Separate update channel for testers?     