import { useState } from "react";
import { Button, Dropdown, Input, Modal, Textarea } from "../../../core/ui";
import { PROVIDER_OPTIONS } from "../vpnHelpers";

export interface VpnPasteProfileInput {
  rawConfig: string;
  name?: string;
  provider: string;
  regionLabel: string;
  note: string;
}

interface VpnConfigModalProps {
  busy: boolean;
  onClose: () => void;
  onSubmit: (input: VpnPasteProfileInput) => Promise<boolean>;
}

export function VpnConfigModal({ busy, onClose, onSubmit }: VpnConfigModalProps) {
  const [pasteName, setPasteName] = useState("");
  const [pasteProvider, setPasteProvider] = useState("oracle");
  const [pasteRegion, setPasteRegion] = useState("");
  const [pasteNote, setPasteNote] = useState("");
  const [pasteRaw, setPasteRaw] = useState("");

  const handleSave = async () => {
    const ok = await onSubmit({
      rawConfig: pasteRaw,
      name: pasteName.trim() || undefined,
      provider: pasteProvider,
      regionLabel: pasteRegion.trim(),
      note: pasteNote.trim(),
    });
    if (ok) {
      setPasteName("");
      setPasteRegion("");
      setPasteNote("");
      setPasteRaw("");
      onClose();
    }
  };

  return (
    <Modal
      onClose={onClose}
      title="Add WireGuard Profile"
      subtitle="Paste a standard [Interface] / [Peer] WireGuard .conf"
      size="xl"
    >
      <div className="p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="space-y-1 min-w-0">
            <label
              className="font-mono-tech text-[9.5px] uppercase"
              style={{ color: "var(--ink-faint)" }}
            >
              Profile Name
            </label>
            <Input
              size="sm"
              value={pasteName}
              onChange={(e) => setPasteName(e.target.value)}
              placeholder="e.g. Oracle Singapore"
            />
          </div>
          <div className="space-y-1 min-w-0">
            <label
              className="font-mono-tech text-[9.5px] uppercase"
              style={{ color: "var(--ink-faint)" }}
            >
              Provider
            </label>
            <Dropdown
              variant="field"
              size="md"
              value={pasteProvider}
              options={PROVIDER_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.label,
              }))}
              onChange={setPasteProvider}
            />
          </div>
          <div className="space-y-1 min-w-0">
            <label
              className="font-mono-tech text-[9.5px] uppercase"
              style={{ color: "var(--ink-faint)" }}
            >
              Region Tag
            </label>
            <Input
              size="sm"
              value={pasteRegion}
              onChange={(e) => setPasteRegion(e.target.value)}
              placeholder="e.g. SGP / NRT"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label
            className="font-mono-tech text-[9.5px] uppercase"
            style={{ color: "var(--ink-faint)" }}
          >
            WireGuard Configuration (.conf)
          </label>
          <Textarea
            rows={10}
            className="font-mono-tech text-[11px]"
            value={pasteRaw}
            onChange={(e) => setPasteRaw(e.target.value)}
            placeholder={`[Interface]\nPrivateKey = ...\nAddress = 10.66.66.2/32\nDNS = 1.1.1.1\n\n[Peer]\nPublicKey = ...\nEndpoint = 203.0.113.10:51820\nAllowedIPs = 0.0.0.0/0\nPersistentKeepalive = 25`}
          />
        </div>

        <div className="space-y-1">
          <label
            className="font-mono-tech text-[9.5px] uppercase"
            style={{ color: "var(--ink-faint)" }}
          >
            Note (optional)
          </label>
          <Input
            value={pasteNote}
            onChange={(e) => setPasteNote(e.target.value)}
            placeholder="Optional memo"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!pasteRaw.trim() || busy}
            onClick={() => void handleSave()}
          >
            Save Profile
          </Button>
        </div>
      </div>
    </Modal>
  );
}
