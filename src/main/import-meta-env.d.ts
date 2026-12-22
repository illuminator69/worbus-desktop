// Build-time values electron-vite puts into the main bundle (MAIN_VITE_* from the environment).
interface ImportMetaEnv {
    // Update popups (I-086): a stand-in release feed for walks on the sandbox VM. Set only by hand
    // when building a test package; no workflow sets it (no-upstream-hosts.harness.ts).
    readonly MAIN_VITE_UPDATE_FEED?: string;
}
