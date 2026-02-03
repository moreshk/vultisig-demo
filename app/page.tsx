"use client";

import { useState, useCallback } from "react";

// Solana RPC endpoint
const SOLANA_RPC = "https://mainnet.helius-rpc.com/?api-key=1b7eba7f-f6ed-4bf8-ae30-cdfdd3f22fb1";

// SDK server endpoint (separate Node.js process for WASM compatibility)
const SDK_SERVER = "http://localhost:3001";

type Step = "create" | "verify" | "wallet" | "import";
type Mode = "create" | "import";

interface VaultState {
  sessionId: string;
  vaultId: string;
  name: string;
  verified: boolean;
  solanaAddress: string | null;
}

export default function Home() {
  // Form state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [vaultName, setVaultName] = useState("My Solana Wallet");
  const [verificationCode, setVerificationCode] = useState("");
  
  // Vault state
  const [vault, setVault] = useState<VaultState | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  
  // UI state
  const [step, setStep] = useState<Step>("create");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("Ready to create wallet");
  
  // Send form
  const [destinationAddress, setDestinationAddress] = useState("");
  const [sendAmount, setSendAmount] = useState("0.001");
  const [txHash, setTxHash] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Mode and import state
  const [mode, setMode] = useState<Mode>("create");
  const [backupData, setBackupData] = useState("");
  const [importPassword, setImportPassword] = useState("");
  const [vaultBackup, setVaultBackup] = useState<string | null>(null);

  // Fetch SOL balance
  const fetchBalance = useCallback(async (address: string) => {
    try {
      const response = await fetch(SOLANA_RPC, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getBalance",
          params: [address],
        }),
      });
      const data = await response.json();
      if (data.result?.value !== undefined) {
        setBalance(data.result.value / 1e9); // Convert lamports to SOL
      }
    } catch (err) {
      console.error("Failed to fetch balance:", err);
    }
  }, []);

  // Create vault
  const createVault = async () => {
    if (!email || !password) {
      setError("Please enter email and password");
      return;
    }

    setLoading(true);
    setError(null);
    setStatus("Creating Fast Vault...");

    try {
      const response = await fetch(`${SDK_SERVER}/vault`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          email,
          password,
          name: vaultName,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to create vault");
      }

      setVault({
        sessionId: data.sessionId,
        vaultId: data.vaultId,
        name: data.name,
        verified: false,
        solanaAddress: null,
      });

      setStatus("Vault created! Check your email for verification code.");
      setStep("verify");
    } catch (err: any) {
      setError(err.message || "Failed to create vault");
      setStatus("Error creating vault");
    } finally {
      setLoading(false);
    }
  };

  // Verify vault
  const verifyVault = async () => {
    if (!verificationCode || !vault) {
      setError("Please enter verification code");
      return;
    }

    setLoading(true);
    setError(null);
    setStatus("Verifying vault...");

    try {
      const response = await fetch(`${SDK_SERVER}/vault`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          sessionId: vault.sessionId,
          code: verificationCode,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Verification failed");
      }

      // Verify response includes the Solana address
      setVault({
        ...vault,
        verified: true,
        solanaAddress: data.solanaAddress,
      });

      // Fetch balance
      await fetchBalance(data.solanaAddress);

      setStatus("Wallet ready!");
      setStep("wallet");
    } catch (err: any) {
      setError(err.message || "Verification failed");
      setStatus("Error verifying vault");
    } finally {
      setLoading(false);
    }
  };

  // Send SOL
  const sendSol = async () => {
    if (!destinationAddress || !sendAmount || !vault) {
      setError("Please enter destination and amount");
      return;
    }

    setLoading(true);
    setError(null);
    setTxHash(null);
    setStatus("Sending SOL...");

    try {
      const response = await fetch(`${SDK_SERVER}/vault`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          sessionId: vault.sessionId,
          toAddress: destinationAddress,
          amount: sendAmount,
          chain: "Solana",
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Transaction failed");
      }

      setTxHash(data.txHash);
      setStatus("Transaction sent!");

      // Refresh balance
      if (vault.solanaAddress) {
        await fetchBalance(vault.solanaAddress);
      }
    } catch (err: any) {
      setError(err.message || "Failed to send SOL");
      setStatus("Transaction failed");
    } finally {
      setLoading(false);
    }
  };

  // Copy address
  const copyAddress = () => {
    if (vault?.solanaAddress) {
      navigator.clipboard.writeText(vault.solanaAddress);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // Import existing vault
  const importVault = async () => {
    if (!backupData || !importPassword) {
      setError("Please enter backup data and password");
      return;
    }

    setLoading(true);
    setError(null);
    setStatus("Importing vault...");

    try {
      const response = await fetch(`${SDK_SERVER}/vault`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "import",
          backup: backupData.trim(),
          password: importPassword,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to import vault");
      }

      setVault({
        sessionId: data.sessionId,
        vaultId: data.vaultId,
        name: data.vaultName,
        verified: true,
        solanaAddress: data.solanaAddress,
      });

      // Fetch balance
      await fetchBalance(data.solanaAddress);

      setStatus("Vault imported successfully!");
      setStep("wallet");
    } catch (err: any) {
      setError(err.message || "Failed to import vault");
      setStatus("Error importing vault");
    } finally {
      setLoading(false);
    }
  };

  // Export vault backup
  const exportVault = async () => {
    if (!vault) return;

    setLoading(true);
    setError(null);
    setStatus("Exporting vault backup...");

    try {
      const response = await fetch(`${SDK_SERVER}/vault`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "export",
          sessionId: vault.sessionId,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to export vault");
      }

      setVaultBackup(data.backup);
      setStatus("Vault exported! Save your backup securely.");
    } catch (err: any) {
      setError(err.message || "Failed to export vault");
      setStatus("Error exporting vault");
    } finally {
      setLoading(false);
    }
  };

  // Copy backup to clipboard
  const copyBackup = () => {
    if (vaultBackup) {
      navigator.clipboard.writeText(vaultBackup);
      setStatus("Backup copied to clipboard!");
    }
  };

  // Download backup as file
  const downloadBackup = () => {
    if (vaultBackup) {
      const blob = new Blob([vaultBackup], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `vultisig-vault-backup-${vault?.name || "vault"}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatus("Backup downloaded!");
    }
  };

  // Switch mode
  const switchMode = (newMode: Mode) => {
    setMode(newMode);
    setStep(newMode === "create" ? "create" : "import");
    setError(null);
    setStatus(newMode === "create" ? "Ready to create wallet" : "Ready to import wallet");
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold bg-gradient-to-r from-cyan-400 to-indigo-400 bg-clip-text text-transparent mb-2">
            Vultisig Fast Vault
          </h1>
          <p className="text-slate-400 text-sm">
            Self-custodial MPC wallet on Solana
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-slate-800/50 backdrop-blur-xl rounded-2xl border border-slate-700/50 p-6 shadow-2xl">
          {/* Status */}
          <div className="mb-6 text-center">
            <span className={`text-sm px-3 py-1 rounded-full ${
              loading 
                ? "bg-amber-500/20 text-amber-400" 
                : error 
                  ? "bg-red-500/20 text-red-400"
                  : "bg-emerald-500/20 text-emerald-400"
            }`}>
              {status}
            </span>
          </div>

          {/* Mode Tabs - only show when not in wallet step */}
          {step !== "wallet" && step !== "verify" && (
            <div className="flex mb-6 bg-slate-900/50 rounded-lg p-1">
              <button
                onClick={() => switchMode("create")}
                className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition ${
                  mode === "create"
                    ? "bg-gradient-to-r from-cyan-500 to-indigo-500 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Create New
              </button>
              <button
                onClick={() => switchMode("import")}
                className={`flex-1 py-2 px-4 rounded-md text-sm font-medium transition ${
                  mode === "import"
                    ? "bg-gradient-to-r from-cyan-500 to-indigo-500 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Import Existing
              </button>
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="mb-4 p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Step 1: Create */}
          {step === "create" && (
            <div className="space-y-4">
              <div>
                <label className="block text-slate-300 text-sm mb-2">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="your@email.com"
                  className="w-full bg-slate-900/50 border border-slate-600 rounded-lg px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition"
                  disabled={loading}
                />
              </div>
              <div>
                <label className="block text-slate-300 text-sm mb-2">Password</label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-slate-900/50 border border-slate-600 rounded-lg px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition"
                  disabled={loading}
                />
              </div>
              <div>
                <label className="block text-slate-300 text-sm mb-2">Wallet Name</label>
                <input
                  type="text"
                  value={vaultName}
                  onChange={(e) => setVaultName(e.target.value)}
                  placeholder="My Wallet"
                  className="w-full bg-slate-900/50 border border-slate-600 rounded-lg px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition"
                  disabled={loading}
                />
              </div>
              <button
                onClick={createVault}
                disabled={loading}
                className="w-full bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-white font-medium py-3 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? "Creating..." : "Create Fast Vault"}
              </button>
            </div>
          )}

          {/* Step 2: Verify */}
          {step === "verify" && (
            <div className="space-y-4">
              <p className="text-slate-400 text-sm text-center">
                Enter the verification code sent to your email
              </p>
              <div>
                <label className="block text-slate-300 text-sm mb-2">Verification Code</label>
                <input
                  type="text"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  placeholder="123456"
                  className="w-full bg-slate-900/50 border border-slate-600 rounded-lg px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition text-center text-2xl tracking-widest"
                  disabled={loading}
                  maxLength={6}
                />
              </div>
              <button
                onClick={verifyVault}
                disabled={loading}
                className="w-full bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-white font-medium py-3 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? "Verifying..." : "Verify & Continue"}
              </button>
            </div>
          )}

          {/* Import Vault Step */}
          {step === "import" && (
            <div className="space-y-4">
              <p className="text-slate-400 text-sm text-center">
                Paste your vault backup data to restore access
              </p>
              <div>
                <label className="block text-slate-300 text-sm mb-2">Backup Data</label>
                <textarea
                  value={backupData}
                  onChange={(e) => setBackupData(e.target.value)}
                  placeholder="Paste your vault backup string here..."
                  className="w-full bg-slate-900/50 border border-slate-600 rounded-lg px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition font-mono text-xs h-32 resize-none"
                  disabled={loading}
                />
              </div>
              <div>
                <label className="block text-slate-300 text-sm mb-2">Vault Password</label>
                <input
                  type="password"
                  value={importPassword}
                  onChange={(e) => setImportPassword(e.target.value)}
                  placeholder="Enter your vault password"
                  className="w-full bg-slate-900/50 border border-slate-600 rounded-lg px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition"
                  disabled={loading}
                />
              </div>
              <button
                onClick={importVault}
                disabled={loading || !backupData || !importPassword}
                className="w-full bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-white font-medium py-3 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? "Importing..." : "Import Vault"}
              </button>
            </div>
          )}

          {/* Step 3: Wallet */}
          {step === "wallet" && vault && (
            <div className="space-y-6">
              {/* Wallet Info */}
              <div className="bg-slate-900/50 rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-slate-400 text-sm">Solana Address</span>
                  <button
                    onClick={copyAddress}
                    className="text-cyan-400 text-xs hover:text-cyan-300"
                  >
                    {copied ? "Copied!" : "Copy"}
                  </button>
                </div>
                <p className="font-mono text-sm text-white break-all">
                  {vault.solanaAddress}
                </p>
              </div>

              {/* Balance */}
              <div className="text-center">
                <p className="text-slate-400 text-sm mb-1">Balance</p>
                <p className="text-4xl font-bold text-white">
                  {balance !== null ? balance.toFixed(6) : "—"}{" "}
                  <span className="text-lg text-slate-400">SOL</span>
                </p>
                <button
                  onClick={() => vault.solanaAddress && fetchBalance(vault.solanaAddress)}
                  className="text-cyan-400 text-sm mt-2 hover:text-cyan-300"
                >
                  Refresh
                </button>
              </div>

              {/* Explorer Link */}
              {vault.solanaAddress && (
                <a
                  href={`https://solscan.io/account/${vault.solanaAddress}`}
            target="_blank"
            rel="noopener noreferrer"
                  className="block text-center text-sm text-indigo-400 hover:text-indigo-300"
                >
                  View on Solscan ↗
                </a>
              )}

              {/* Backup Section */}
              <div className="border-t border-slate-700 pt-6 space-y-4">
                <h3 className="text-white font-medium">Backup Vault</h3>
                <p className="text-slate-400 text-xs">
                  Export your vault to restore access later. Keep this backup secure!
                </p>

                {!vaultBackup ? (
                  <button
                    onClick={exportVault}
                    disabled={loading}
                    className="w-full bg-slate-700 hover:bg-slate-600 text-white font-medium py-3 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? "Exporting..." : "Export Vault Backup"}
                  </button>
                ) : (
                  <div className="space-y-3">
                    <div className="bg-slate-900/50 rounded-lg p-3 max-h-24 overflow-y-auto">
                      <code className="text-xs text-emerald-400 break-all">{vaultBackup.slice(0, 100)}...</code>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={copyBackup}
                        className="flex-1 bg-slate-700 hover:bg-slate-600 text-white text-sm py-2 rounded-lg transition"
                      >
                        Copy to Clipboard
                      </button>
                      <button
                        onClick={downloadBackup}
                        className="flex-1 bg-slate-700 hover:bg-slate-600 text-white text-sm py-2 rounded-lg transition"
                      >
                        Download File
                      </button>
                    </div>
                    <p className="text-amber-400 text-xs text-center">
                      Store this backup securely. Anyone with this backup and your password can access your vault.
                    </p>
                  </div>
                )}
              </div>

              {/* Send Form */}
              <div className="border-t border-slate-700 pt-6 space-y-4">
                <h3 className="text-white font-medium">Send SOL</h3>
                <div>
                  <label className="block text-slate-300 text-sm mb-2">
                    Destination Address
                  </label>
                  <input
                    type="text"
                    value={destinationAddress}
                    onChange={(e) => setDestinationAddress(e.target.value)}
                    placeholder="Solana address..."
                    className="w-full bg-slate-900/50 border border-slate-600 rounded-lg px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition text-sm font-mono"
                    disabled={loading}
                  />
                </div>
                <div>
                  <label className="block text-slate-300 text-sm mb-2">
                    Amount (SOL)
                  </label>
                  <input
                    type="number"
                    value={sendAmount}
                    onChange={(e) => setSendAmount(e.target.value)}
                    placeholder="0.001"
                    step="0.001"
                    min="0"
                    className="w-full bg-slate-900/50 border border-slate-600 rounded-lg px-4 py-3 text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 transition"
                    disabled={loading}
                  />
                </div>
                <button
                  onClick={sendSol}
                  disabled={loading || !destinationAddress || !sendAmount}
                  className="w-full bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-white font-medium py-3 rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? "Sending..." : "Send SOL"}
                </button>

                {/* Transaction Result */}
                {txHash && (
                  <div className="mt-4 p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-lg">
                    <p className="text-emerald-400 text-sm mb-2">Transaction Sent!</p>
                    <a
                      href={`https://solscan.io/tx/${txHash}`}
            target="_blank"
            rel="noopener noreferrer"
                      className="text-xs font-mono text-cyan-400 hover:text-cyan-300 break-all"
                    >
                      {txHash}
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="text-center mt-6 text-slate-500 text-xs">
          <p>MPC threshold signatures • No single point of failure</p>
          <p className="mt-1">Your key shard + VultiServer = 2-of-2</p>
        </div>
      </div>
    </div>
  );
}
