import express from "express";
import cors from "cors";
import { Vultisig, MemoryStorage, Chain } from "@vultisig/sdk";

const app = express();
app.use(cors());
app.use(express.json());

// In-memory storage for demo sessions
const sdkInstances = new Map();
const vaultStore = new Map();

// Initialize SDK on startup
let sdkReady = false;
let sdkError = null;

(async () => {
  try {
    console.log("Pre-initializing SDK to load WASM modules...");
    const testSdk = new Vultisig({ storage: new MemoryStorage() });
    await testSdk.initialize();
    testSdk.dispose();
    sdkReady = true;
    console.log("SDK WASM modules loaded successfully!");
  } catch (err) {
    sdkError = err.message;
    console.error("Failed to initialize SDK:", err);
  }
})();

app.get("/health", (req, res) => {
  res.json({ ready: sdkReady, error: sdkError });
});

app.post("/vault", async (req, res) => {
  const { action, sessionId, ...params } = req.body;

  if (!sdkReady) {
    return res.status(503).json({ error: sdkError || "SDK not ready" });
  }

  try {
    switch (action) {
      case "create": {
        const { email, password, name } = params;

        // Create SDK with memory storage
        const sdk = new Vultisig({
          storage: new MemoryStorage(),
        });

        await sdk.initialize();

        console.log(`Creating fast vault for ${email}...`);

        // Create Fast Vault
        const vaultId = await sdk.createFastVault({
          name: name || "Demo Vault",
          email,
          password,
          onProgress: (step) => {
            console.log(`Vault creation: ${step.step} - ${step.message}`);
          },
        });

        // Generate session ID
        const newSessionId = crypto.randomUUID();

        // Store the SDK instance and vault info
        sdkInstances.set(newSessionId, sdk);
        vaultStore.set(newSessionId, { vaultId, password });

        console.log(`Vault created: ${vaultId}`);

        return res.json({
          success: true,
          sessionId: newSessionId,
          vaultId,
          needsVerification: true,
        });
      }

      case "verify": {
        const { code } = params;

        const sdk = sdkInstances.get(sessionId);
        const vaultData = vaultStore.get(sessionId);

        if (!sdk || !vaultData) {
          return res.status(404).json({ error: "Session not found" });
        }

        console.log(`Verifying vault with code: ${code}...`);

        // Verify the vault with email code
        const vault = await sdk.verifyVault(vaultData.vaultId, code);

        // Get Solana address
        const solanaAddress = await vault.address(Chain.Solana);

        console.log(`Vault verified! Solana address: ${solanaAddress}`);

        return res.json({
          success: true,
          verified: true,
          solanaAddress,
        });
      }

      case "getAddress": {
        const { chain } = params;

        const sdk = sdkInstances.get(sessionId);
        const vaultData = vaultStore.get(sessionId);

        if (!sdk || !vaultData) {
          return res.status(404).json({ error: "Session not found" });
        }

        const vaults = await sdk.listVaults();
        if (vaults.length === 0) {
          return res.status(404).json({ error: "No vaults found" });
        }

        const vault = await sdk.getVault(vaults[0].id, vaultData.password);
        const address = await vault.address(chain || Chain.Solana);

        return res.json({
          success: true,
          address,
          chain: chain || "Solana",
        });
      }

      case "send": {
        const { toAddress, amount, chain } = params;

        const sdk = sdkInstances.get(sessionId);
        const vaultData = vaultStore.get(sessionId);

        if (!sdk || !vaultData) {
          return res.status(404).json({ error: "Session not found" });
        }

        const vaults = await sdk.listVaults();
        if (vaults.length === 0) {
          return res.status(404).json({ error: "No vaults found" });
        }

        const vault = await sdk.getVault(vaults[0].id, vaultData.password);
        const targetChain = chain || Chain.Solana;

        console.log(`Sending ${amount} on ${targetChain} to ${toAddress}...`);

        // Get the native coin for the chain
        const nativeCoin = await vault.getNativeCoin(targetChain);

        // Build transfer payload
        const payload = await vault.buildTransfer({
          coin: nativeCoin,
          to: toAddress,
          amount: parseFloat(amount),
        });

        // Sign and broadcast
        const signature = await vault.sign(payload);
        const txHash = await vault.broadcast(payload, signature);

        console.log(`Transaction sent: ${txHash}`);

        return res.json({
          success: true,
          txHash,
        });
      }

      case "export": {
        const sdk = sdkInstances.get(sessionId);
        const vaultData = vaultStore.get(sessionId);

        if (!sdk || !vaultData) {
          return res.status(404).json({ error: "Session not found" });
        }

        const vaults = await sdk.listVaults();
        if (vaults.length === 0) {
          return res.status(404).json({ error: "No vaults found" });
        }

        const vault = await sdk.getVault(vaults[0].id, vaultData.password);

        console.log("Exporting vault as base64...");

        // Export vault as base64 string for easy storage
        const backupData = await vault.exportAsBase64(vaultData.password);

        console.log("Vault exported successfully");

        return res.json({
          success: true,
          backup: backupData,
          vaultName: vaults[0].name || "Vault Backup",
        });
      }

      case "import": {
        const { backup, password } = params;

        if (!backup || !password) {
          return res.status(400).json({ error: "Backup data and password required" });
        }

        console.log("Importing vault from backup...");

        // Create new SDK instance for this session
        const sdk = new Vultisig({
          storage: new MemoryStorage(),
        });

        await sdk.initialize();

        try {
          // Convert base64 string to File-like object for addVault
          const binaryString = atob(backup);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          const blob = new Blob([bytes], { type: "application/octet-stream" });
          const file = new File([blob], "vault-backup.bak", { type: "application/octet-stream" });

          // Import the vault
          const vault = await sdk.addVault(file, password);

          // Generate session ID
          const newSessionId = crypto.randomUUID();

          // Get vault info
          const vaults = await sdk.listVaults();
          const vaultInfo = vaults[0];

          // Store SDK instance and vault data
          sdkInstances.set(newSessionId, sdk);
          vaultStore.set(newSessionId, { vaultId: vaultInfo.id, password });

          // Get Solana address
          const solanaAddress = await vault.address(Chain.Solana);

          console.log(`Vault imported! Solana address: ${solanaAddress}`);

          return res.json({
            success: true,
            sessionId: newSessionId,
            vaultId: vaultInfo.id,
            vaultName: vaultInfo.name || "Imported Vault",
            solanaAddress,
          });
        } catch (importError) {
          sdk.dispose();
          throw new Error(`Failed to import vault: ${importError.message}`);
        }
      }

      default:
        return res.status(400).json({ error: "Unknown action" });
    }
  } catch (error) {
    console.error("Vault API error:", error);
    return res.status(500).json({ error: error.message || "An error occurred" });
  }
});

const PORT = 3001;
app.listen(PORT, () => {
  console.log(`Vultisig SDK server running on http://localhost:${PORT}`);
});
