"use client";

import { useMemo, useState } from "react";
import { GlassButton, GlassInput } from "@/components/ui/glass";
import { toast } from "sonner";

const sources = ["facebook", "instagram", "tiktok", "linkedin", "google", "whatsapp", "email"];

export function AdminCampaignLinkBuilder() {
  const [path, setPath] = useState("/apply");
  const [source, setSource] = useState("facebook");
  const [campaign, setCampaign] = useState("");
  const [medium, setMedium] = useState("paid_social");
  const generated = useMemo(() => {
    const url = new URL(path.startsWith("/") ? path : `/${path}`, "https://dreamlanguagesug.online");
    url.searchParams.set("utm_source", source);
    url.searchParams.set("utm_medium", medium);
    if (campaign.trim()) url.searchParams.set("utm_campaign", campaign.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-|-$/g, "").slice(0, 120));
    return url.toString();
  }, [campaign, medium, path, source]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(generated);
      toast.success("Campaign link copied.");
    } catch {
      toast.error("Clipboard access was blocked. Select and copy the campaign link.");
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1 text-sm"><span>Landing page path</span><GlassInput value={path} onChange={(event) => setPath(event.target.value)} placeholder="/apply" /></label>
        <label className="space-y-1 text-sm"><span>Platform / source</span><select className="glass w-full rounded-xl px-4 py-3" value={source} onChange={(event) => setSource(event.target.value)}>{sources.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="space-y-1 text-sm"><span>Campaign name</span><GlassInput value={campaign} onChange={(event) => setCampaign(event.target.value)} placeholder="january-intake-2027" /></label>
        <label className="space-y-1 text-sm"><span>Campaign type</span><select className="glass w-full rounded-xl px-4 py-3" value={medium} onChange={(event) => setMedium(event.target.value)}><option value="paid_social">Paid social</option><option value="organic_social">Organic social</option><option value="cpc">Search ads</option><option value="email">Email</option><option value="referral">Referral</option></select></label>
      </div>
      <label className="block space-y-1 text-sm"><span>Tagged tracking link</span><textarea className="glass min-h-20 w-full rounded-xl p-3 text-xs" readOnly value={generated} /></label>
      <GlassButton type="button" onClick={() => void copyLink()}>Copy campaign link</GlassButton>
    </div>
  );
}
