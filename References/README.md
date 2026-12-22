# Open-source research references

These are references for architecture and compatibility research, not bundled code. Inspect licenses and provenance before reusing anything.

- Intelinsidecom Roblox-Webserver: https://github.com/Intelinsidecom/Roblox-Webserver — legacy client/server API concepts, asset flow, server orchestration. The upstream README describes components as mixed complete/incomplete; not a turnkey backend.
- Intelinsidecom Roblox-Website: https://github.com/Intelinsidecom/Roblox-Website — classic-era site structure and ASP.NET architecture reference.
- SrCookie450 economy-simulator-fixed: https://github.com/SrCookie450/economy-simulator-fixed — economy design reference only; Monoblox must use a server-validated ledger.
- Fengari Lua VM: https://github.com/fengari-lua/fengari — candidate for browser Lua tooling. Untrusted scripts must not get unrestricted browser or server access.
- Supabase Storage guide: https://supabase.com/docs/guides/storage — official upload and access-control documentation.
- Render Web Services: https://render.com/docs/web-services — official deployment guidance.

## Compatibility boundary
Monoblox accepts and stores creator-uploaded RBXL/RBXM files. That does not mean it can load them into a live world yet; an original parser/converter and runtime remain separate work. Only upload assets you own or have permission to use.


## Monoblox deployment and download
- Live Monoblox reference deployment: https://monobl0x.onrender.com/
- Render service: https://dashboard.render.com/web/srv-dclebdjl550s7394i5ig
- User-provided live deployment reference: https://dashboard.render.com/web/srv-dclebdjl550s7394i5ig/deploys/dep-dclebdrl550s7394i6h0
- Website download endpoint: /download — redirects to the latest GitHub main-branch source ZIP. This is the project source, not a compiled desktop player.
- Browser configuration is read from Render environment variables: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Never put a Supabase service-role key in browser-delivered configuration.
