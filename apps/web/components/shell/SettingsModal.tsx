"use client";
import { useState } from "react";
import { NETWORK_SWITCH, ordersEnabled } from "@/lib/config";
import { useNetwork } from "@/lib/network";
import { MAX_SLIPPAGE_BPS, setSlippage, setSound, useSlippage, useSound, validSlippage } from "@/lib/settings";
import { Modal } from "../ui/Modal";
import { NetworkSwitch } from "./TopBar";

const PRESETS = [10, 50, 100];

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} label="Settings" title="Settings">
      <SettingsBody />
    </Modal>
  );
}

function SettingsBody() {
  const bps = useSlippage();
  const net = useNetwork();
  const sound = useSound();
  const [custom, setCustom] = useState(PRESETS.includes(bps) ? "" : String(bps / 100));
  const customBps = Math.round(Number(custom) * 100);
  const bad = custom !== "" && !validSlippage(customBps);
  return (
    <div className="modal-body stack-lg">
      {NETWORK_SWITCH && (
        <section className="stack">
          <h3>Network</h3>
          <NetworkSwitch block />
          <p className="help">
            {net.id === "testnet" ? "Practice with free money. Nothing here has value." : ordersEnabled("mainnet") ? "Real prices and real money." : "Real prices and balances. Orders are switched off in this version."}
          </p>
        </section>
      )}
      <section className="stack">
        <h3>Price protection</h3>
        <p className="help">If the price drops by more than this before your order fills, the order is cancelled and you keep your money.</p>
        <div className="row">
          <div className="seg grow" role="group" aria-label="Price protection">
            {PRESETS.map((p) => (
              <button
                key={p}
                aria-pressed={bps === p && custom === ""}
                onClick={() => {
                  setCustom("");
                  setSlippage(p);
                }}
              >
                {p / 100}%
              </button>
            ))}
          </div>
          <label className={`field small${bad ? " invalid" : ""}`}>
            <input
              inputMode="decimal"
              placeholder="Custom"
              aria-label="Custom price protection in percent"
              aria-invalid={bad}
              value={custom}
              onChange={(e) => {
                if (!/^\d?(\.\d{0,2})?$/.test(e.target.value)) return;
                setCustom(e.target.value);
                setSlippage(Math.round(Number(e.target.value) * 100));
              }}
            />
            <span className="unit">%</span>
          </label>
        </div>
        {bad && <p className="help down">Choose between 0.01% and {MAX_SLIPPAGE_BPS / 100}%.</p>}
        {!bad && bps > 100 && <p className="help warn-text">A high value can fill your order at a noticeably worse price.</p>}
      </section>
      <section className="stack">
        <h3>Wheel sound</h3>
        <div className="seg" role="group" aria-label="Wheel sound">
          <button aria-pressed={sound} onClick={() => setSound(true)}>
            On
          </button>
          <button aria-pressed={!sound} onClick={() => setSound(false)}>
            Off
          </button>
        </div>
      </section>
    </div>
  );
}
