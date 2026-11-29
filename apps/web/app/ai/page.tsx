"use client";
import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import AiChat from "@/components/AiChat";
import { LiveBadge } from "@/components/Shell";

export default function Page() { return <Suspense><Ai /></Suspense>; }
function Ai() {
  const q = useSearchParams().get("q");
  useEffect(() => { if (q) setTimeout(() => { const i = document.querySelector<HTMLInputElement>(".composer input"); if (i) { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!; set.call(i, q); i.dispatchEvent(new Event("input", { bubbles: true })); } }, 300); }, [q]);
  return (<>
    <div className="top"><div><h1>Surrey AI</h1><div className="sub">Ask anything about your team, leads, cases or money — answers come from live CRM data</div></div><LiveBadge /></div>
    <div className="card" style={{ height: "calc(100vh - 150px)", padding: 0, display: "flex", flexDirection: "column" }}><AiChat big context="full AI page" /></div>
  </>);
}
