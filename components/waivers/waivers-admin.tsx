"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  FileSignature,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  createWaiverTemplate,
  deleteWaiverTemplate,
  updateWaiverTemplate,
  uploadTemplatePdf,
  type WaiverTemplateRow,
  type SignedWaiverRow,
} from "@/app/(dashboard)/settings/waivers/actions";
import { getWaiverPdfDownloadUrl } from "@/app/(dashboard)/students/actions";

const inputCls =
  "w-full rounded-lg border border-[#222] bg-black px-3 py-2 text-sm text-white placeholder:text-[#555] focus:outline-none focus:border-[#444]";

function ToggleChip({
  checked,
  label,
  onClick,
}: {
  checked: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
        checked
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
          : "border-[#222] bg-black text-[#777] hover:text-white",
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", checked ? "bg-emerald-400" : "bg-[#444]")} />
      {label}
    </button>
  );
}

function TemplateDialog({
  template,
  onClose,
}: {
  template: WaiverTemplateRow | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState(template?.name ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const [required, setRequired] = useState(template?.required ?? true);
  const [enabled, setEnabled] = useState(template?.enabled ?? true);
  const [error, setError] = useState<string | null>(null);

  function save() {
    setError(null);
    startTransition(async () => {
      const result = template
        ? await updateWaiverTemplate(template.id, {
            name,
            body,
            required,
            enabled,
          })
        : await createWaiverTemplate({ name, body, required, enabled });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      if (
        !template &&
        fileInput.current?.files?.[0] &&
        "data" in result &&
        typeof (result.data as { id?: unknown }).id === "string"
      ) {
        const formData = new FormData();
        formData.set("pdf", fileInput.current.files[0]);
        await uploadTemplatePdf((result.data as { id: string }).id, formData);
      }

      toast.success(template ? "Waiver updated" : "Waiver created");
      router.refresh();
      onClose();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm">
      <div className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl border border-[#1f1f1f] bg-[#0a0a0a] shadow-2xl max-h-[92dvh] flex flex-col">
        <div className="flex items-center justify-between border-b border-[#141414] px-6 py-4">
          <h2 className="text-base font-semibold text-white">
            {template ? "Edit waiver" : "New waiver"}
          </h2>
          <button onClick={onClose} className="rounded-md p-1.5 text-[#777] hover:bg-[#111] hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div className="space-y-2">
            <label className="text-xs font-medium uppercase tracking-wider text-[#888]">Title</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Liability Waiver"
              className={inputCls}
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium uppercase tracking-wider text-[#888]">
              Full waiver text
            </label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={14}
              placeholder="Paste the complete waiver text here. Plain text or simple markdown is fine."
              className={cn(inputCls, "resize-y leading-relaxed")}
            />
            <p className="text-xs text-[#555]">
              Students must read and accept this exact text. A snapshot is saved with every signature.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <ToggleChip checked={required} label={required ? "Required" : "Optional"} onClick={() => setRequired(!required)} />
            <ToggleChip checked={enabled} label={enabled ? "Enabled" : "Disabled"} onClick={() => setEnabled(!enabled)} />
          </div>

          {!template && (
            <div className="space-y-2">
              <label className="text-xs font-medium uppercase tracking-wider text-[#888]">
                Optional PDF copy
              </label>
              <input ref={fileInput} type="file" accept="application/pdf" className="text-xs text-[#777]" />
            </div>
          )}

          {error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-[#141414] px-6 py-4">
          <button
            onClick={onClose}
            className="h-9 rounded-lg border border-[#222] px-4 text-sm text-[#999] hover:text-white"
          >
            Cancel
          </button>
          <button
            onClick={save}
            disabled={pending || !name.trim() || !body.trim()}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-black hover:bg-white/90 disabled:opacity-40"
          >
            {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {template ? "Save waiver" : "Create waiver"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function WaiversAdmin({
  templates,
  signedWaivers,
}: {
  templates: WaiverTemplateRow[];
  signedWaivers: SignedWaiverRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<WaiverTemplateRow | null>(null);
  const uploadInputs = useRef<Record<string, HTMLInputElement | null>>({});

  const enabledCount = templates.filter((t) => t.enabled).length;
  const requiredCount = templates.filter((t) => t.enabled && t.required).length;

  function mutate(fn: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        toast.error(result.error ?? "Action failed.");
        return;
      }
      toast.success(success);
      router.refresh();
    });
  }

  function uploadPdf(template: WaiverTemplateRow, file: File | undefined) {
    if (!file) return;
    const formData = new FormData();
    formData.set("pdf", file);
    mutate(() => uploadTemplatePdf(template.id, formData), "PDF uploaded");
  }

  return (
    <div className="space-y-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Digital Waivers</h1>
          <p className="mt-1 text-sm text-[#999]">
            Configure the exact waiver text students must accept before signing.
          </p>
        </div>
        <button
          onClick={() => {
            setEditing(null);
            setDialogOpen(true);
          }}
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-black hover:bg-white/90"
        >
          <Plus className="h-4 w-4" />
          New waiver
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: "Templates", value: templates.length },
          { label: "Enabled", value: enabledCount },
          { label: "Signed", value: signedWaivers.length },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border border-[#1a1a1a] bg-[#0a0a0a] p-4">
            <p className="text-xs uppercase tracking-wider text-[#555]">{stat.label}</p>
            <p className="mt-1 text-2xl font-semibold text-white">{stat.value}</p>
          </div>
        ))}
      </div>

      {requiredCount === 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
          No enabled required waiver is configured. Staff and students will see “Add a waiver in Settings.”
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-medium uppercase tracking-wider text-[#777]">Waiver templates</h2>
        {templates.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#222] bg-[#080808] px-6 py-14 text-center">
            <FileSignature className="mx-auto h-8 w-8 text-[#444]" />
            <p className="mt-3 text-sm font-medium text-white">No waiver configured</p>
            <p className="mt-1 text-xs text-[#666]">Paste your gym&apos;s waiver text to start collecting signatures.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {templates.map((template) => (
              <div key={template.id} className="rounded-xl border border-[#1f1f1f] bg-[#0a0a0a] p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-white">{template.name}</h3>
                      {template.required && (
                        <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                          Required
                        </span>
                      )}
                      <span className={cn(
                        "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                        template.enabled
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-[#333] bg-black text-[#777]",
                      )}>
                        {template.enabled ? "Enabled" : "Disabled"}
                      </span>
                    </div>
                    <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm leading-relaxed text-[#999]">
                      {template.body?.trim() || "No waiver text configured."}
                    </p>
                    <p className="mt-2 text-xs text-[#555]">
                      {template.signed_count} signed · Created {new Date(template.created_at).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => {
                        setEditing(template);
                        setDialogOpen(true);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#222] px-3 text-xs text-[#bbb] hover:text-white"
                    >
                      <Pencil className="h-3 w-3" /> Edit
                    </button>
                    <button
                      onClick={() =>
                        mutate(
                          () => updateWaiverTemplate(template.id, { enabled: !template.enabled }),
                          template.enabled ? "Waiver disabled" : "Waiver enabled",
                        )
                      }
                      className="h-8 rounded-lg border border-[#222] px-3 text-xs text-[#bbb] hover:text-white"
                    >
                      {template.enabled ? "Disable" : "Enable"}
                    </button>
                    <input
                      ref={(el) => {
                        uploadInputs.current[template.id] = el;
                      }}
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      onChange={(e) => uploadPdf(template, e.target.files?.[0])}
                    />
                    <button
                      onClick={() => uploadInputs.current[template.id]?.click()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#222] px-3 text-xs text-[#bbb] hover:text-white"
                    >
                      <Upload className="h-3 w-3" /> PDF
                    </button>
                    {template.pdf_template_url && (
                      <a
                        href={template.pdf_template_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#222] px-3 text-xs text-[#bbb] hover:text-white"
                      >
                        <FileText className="h-3 w-3" /> View
                      </a>
                    )}
                    <button
                      onClick={() => {
                        if (window.confirm("Delete this waiver template? Signed records will remain.")) {
                          mutate(() => deleteWaiverTemplate(template.id), "Waiver deleted");
                        }
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-500/20 px-3 text-xs text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-medium uppercase tracking-wider text-[#777]">
          <Users className="h-4 w-4" /> Signed waivers
        </h2>
        <div className="overflow-hidden rounded-xl border border-[#1a1a1a] bg-[#0a0a0a]">
          {signedWaivers.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[#666]">No signed waivers yet.</p>
          ) : (
            signedWaivers.map((waiver) => (
              <div key={waiver.id} className="flex items-center gap-4 border-b border-[#111] px-5 py-3 last:border-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">{waiver.student_name}</p>
                  <p className="text-xs text-[#666]">
                    {waiver.waiver_type} · Signed by {waiver.signed_by_name ?? "Unknown"} ·{" "}
                    {new Date(waiver.signed_at).toLocaleString()}
                  </p>
                </div>
                {(waiver.pdf_path || waiver.pdf_url) && (
                  <button
                    onClick={() => {
                      startTransition(async () => {
                        const result = await getWaiverPdfDownloadUrl(waiver.id);
                        if (!result.ok) {
                          toast.error(result.error);
                          return;
                        }
                        window.open(result.data.url, "_blank", "noopener,noreferrer");
                      });
                    }}
                    className="rounded-lg border border-[#222] px-3 py-1.5 text-xs text-[#bbb] hover:text-white"
                  >
                    PDF
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {dialogOpen && <TemplateDialog template={editing} onClose={() => setDialogOpen(false)} />}
      {pending && <div className="fixed bottom-4 right-4 rounded-lg bg-white px-3 py-2 text-xs font-medium text-black">Saving…</div>}
    </div>
  );
}
