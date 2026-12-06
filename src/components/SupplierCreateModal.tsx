import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Building2, LoaderCircle, Plus, X } from "lucide-react";
import type { SupplierPayload } from "../services/api";

interface SupplierCreateModalProps {
  open: boolean;
  onCreate: (supplier: SupplierPayload) => Promise<void>;
  onCreated: (name: string) => void;
  onClose: () => void;
  onError: (error: unknown) => void;
}

export const SupplierCreateModal: React.FC<SupplierCreateModalProps> = ({
  open,
  onCreate,
  onCreated,
  onClose,
  onError,
}) => {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setName("");
      setPhone("");
      setAddress("");
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, saving, onClose]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const supplierName = name.trim();
    const supplierAddress = address.trim();
    if (!supplierName || !supplierAddress || saving) return;

    setSaving(true);
    try {
      await onCreate({
        name: supplierName,
        phone: phone.replace(/\D/g, ""),
        address: supplierAddress,
      });
      onCreated(supplierName);
      onClose();
    } catch (error) {
      onError(error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[140] flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) onClose();
          }}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="purchase-add-supplier-title"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-[#eee8df] bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#efede8] px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fff0c7] text-[#a86600]">
                  <Building2 size={19} aria-hidden="true" />
                </span>
                <div>
                  <h2 id="purchase-add-supplier-title" className="text-lg font-bold text-[#272727]">Add supplier</h2>
                  <p className="mt-0.5 text-sm text-[#77736d]">The supplier will be ready to use in this purchase.</p>
                </div>
              </div>
              <button type="button" aria-label="Close" disabled={saving} onClick={onClose} className="shrink-0 rounded-lg p-1.5 text-[#77736d] transition hover:bg-[#f6f5f2] disabled:opacity-50">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={submit}>
              <div className="grid gap-3 p-5">
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-[#77736d]">
                  Supplier name
                  <input required autoFocus value={name} onChange={(event) => setName(event.target.value)} className="h-11 rounded-lg border border-[#e8e4dd] bg-[#f8f7f4] px-3 text-sm font-normal text-[#272727] outline-none focus:border-[#c58a00] focus:bg-white" placeholder="Business or person name" />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-[#77736d]">
                  Phone number
                  <input type="text" inputMode="numeric" pattern="[0-9]*" value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, ""))} onPaste={(event) => { event.preventDefault(); setPhone(event.clipboardData.getData("text").replace(/\D/g, "")); }} className="h-11 rounded-lg border border-[#e8e4dd] bg-[#f8f7f4] px-3 text-sm font-normal text-[#272727] outline-none focus:border-[#c58a00] focus:bg-white" placeholder="Optional" />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-[#77736d]">
                  Address
                  <input required value={address} onChange={(event) => setAddress(event.target.value)} className="h-11 rounded-lg border border-[#e8e4dd] bg-[#f8f7f4] px-3 text-sm font-normal text-[#272727] outline-none focus:border-[#c58a00] focus:bg-white" placeholder="Supplier address" />
                </label>
              </div>
              <div className="flex justify-end gap-2 border-t border-[#efede8] bg-[#fffdfa] px-5 py-3">
                <button type="button" disabled={saving} onClick={onClose} className="h-10 rounded-lg border border-[#e9e3d9] bg-white px-4 text-sm font-semibold text-[#555] shadow-sm transition hover:bg-[#f8f6f2] disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={saving} className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#ffe4a0] px-4 text-sm font-semibold text-[#493819] shadow-sm transition hover:bg-[#ffdc82] disabled:cursor-not-allowed disabled:opacity-60">
                  {saving ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
                  {saving ? "Adding supplier…" : "Add supplier"}
                </button>
              </div>
            </form>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
