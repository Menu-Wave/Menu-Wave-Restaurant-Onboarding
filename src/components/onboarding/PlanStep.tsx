import { useEffect, useState } from "react";
import { supabase, naira, type Plan, type Restaurant } from "@/lib/supabase";
import { Card, ErrorBox, btnPrimary, btnGhost } from "./ui";
import { Check, Gamepad2, Sparkles } from "lucide-react";

const labels: Record<string, string> = {
  online_ordering: "Online ordering", qr_ordering: "QR ordering", cashier_dashboard: "Cashier dashboard",
  kitchen_display: "Kitchen display", order_tracking: "Order tracking", basic_sales_statistics: "Basic sales statistics",
  advanced_analytics: "Advanced sales analytics", ai_analysis: "AI sales summaries & recommendations",
  ai_chatbot: "Menu-Wave AI Assistant", revenue_forecasting: "Revenue forecasting",
  demand_forecasting: "Customer demand forecasting", priority_support: "Priority support",
};
const earlyFeatures = [
  "QR ordering and customer order tracking",
  "Cashier dashboard and kitchen display",
  "Call Waiter service requests",
  "Menu management",
  "Restaurant analytics",
];

export function PlanStep({ restaurant, itemCount, onBack, onStarted }: { restaurant: Restaurant; itemCount: number; onBack: () => void; onStarted: () => void }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [earlyAccess, setEarlyAccess] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      supabase.from("platform_settings").select("value").eq("key", "early_access_enabled").maybeSingle(),
      supabase.from("subscription_plans").select("id, code, name, description, monthly_price_kobo, features, limits, display_order").eq("is_active", true).order("display_order"),
    ]).then(([setting, planResult]) => {
      if (setting.data) setEarlyAccess(setting.data.value === true || setting.data.value === "true");
      if (planResult.error) setError(planResult.error.message); else setPlans((planResult.data as Plan[]) ?? []);
    });
  }, []);

  const activateEarlyAccess = async () => {
    setBusy("early"); setError(null);
    try {
      const { error: rpcError } = await supabase.rpc("activate_early_access");
      if (rpcError) throw rpcError;
      onStarted();
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't activate early access"); setBusy(null); }
  };

  const choosePaidPlan = async (plan: Plan) => {
    setBusy(plan.code); setError(null);
    try {
      const menuLimit = Number(plan.limits?.menu_items ?? 0), tableLimit = Number(plan.limits?.tables ?? 0);
      if ((menuLimit && itemCount > menuLimit) || (tableLimit && restaurant.table_count > tableLimit)) throw new Error("Your restaurant is above this plan's limits.");
      const { error: rpcError } = await supabase.rpc("select_trial_plan", { p_plan_code: plan.code });
      if (rpcError) throw rpcError;
      onStarted();
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't select plan"); setBusy(null); }
  };

  if (earlyAccess) return <div className="mw-plan-step">
    <Card className="mw-plan-intro"><div className="mw-step-heading"><span><Sparkles size={21}/></span><div>
      <p className="mw-kicker">FREE EARLY ACCESS</p><h2>Use Menu-Wave free while we keep building.</h2>
      <p>We're opening Menu-Wave to real restaurants so we can learn, improve and build the right features with you.</p>
    </div></div></Card>
    <ErrorBox message={error} />
    <div className="mx-auto max-w-2xl"><div className="mw-plan-card mw-plan-featured">
      <span className="mw-plan-badge">EARLY ACCESS</span>
      <p className="mw-plan-name">Menu-Wave Early Access</p>
      <p className="mw-plan-desc">Start using Menu-Wave in your restaurant today and help shape what comes next.</p>
      <p className="mw-plan-price">FREE<span> for now</span></p>
      <p className="mw-plan-limit">No payment or card required.</p>
      <ul>{earlyFeatures.map(f=><li key={f}><Check size={15}/>{f}</li>)}</ul>
      <div className="mt-5 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm text-slate-600">
        <p className="flex items-center gap-2 font-bold text-slate-900"><Gamepad2 size={17}/> More is on the way</p>
        <p className="mt-1 leading-6">Table games and leaderboards, deeper insights, AI-powered restaurant intelligence and more are still being developed.</p>
      </div>
      <p className="mt-5 text-xs leading-5 text-slate-500">Paid plans will come later. We'll let early-access restaurants know before any paid subscription is required.</p>
      <button onClick={activateEarlyAccess} disabled={!!busy} className={`${btnPrimary} mt-5 w-full`}>{busy === "early" ? "Activating early access…" : `Join Early Access for ${restaurant.name} →`}</button>
    </div></div>
    <div className="mw-plan-back"><button onClick={onBack} className={btnGhost}>← Back to restaurant</button></div>
  </div>;

  return <div className="mw-plan-step">
    <Card className="mw-plan-intro"><div className="mw-step-heading"><span><Sparkles size={21}/></span><div><p className="mw-kicker">14-DAY FREE TRIAL</p><h2>Choose what you want to explore.</h2><p>No card required today. Your plan only starts billing after the trial when you subscribe.</p></div></div></Card>
    <ErrorBox message={error} />
    <div className="mw-plan-grid">{plans.map((p) => {
      const menuLimit=Number(p.limits?.menu_items ?? 0), tableLimit=Number(p.limits?.tables ?? 0);
      const tooSmall=(menuLimit>0&&itemCount>menuLimit)||(tableLimit>0&&restaurant.table_count>tableLimit);
      const featureList=Object.entries(p.features ?? {}).filter(([,v])=>v).map(([k])=>labels[k] ?? k.replaceAll("_"," "));
      return <div key={p.id} className={`mw-plan-card ${p.code === "growth" ? "mw-plan-featured" : ""}`}>
        {p.code === "growth" && <span className="mw-plan-badge">MOST POPULAR</span>}
        <p className="mw-plan-name">{p.name}</p><p className="mw-plan-desc">{p.description}</p>
        <p className="mw-plan-price">{naira(p.monthly_price_kobo/100)}<span>/month</span></p>
        <p className="mw-plan-limit">Up to {menuLimit} menu items · {tableLimit} tables</p>
        <ul>{featureList.map(f=><li key={f}><Check size={15}/>{f}</li>)}</ul>
        {tooSmall && <p className="mw-plan-warning">Your menu or table count is above this plan's limits.</p>}
        <button onClick={()=>choosePaidPlan(p)} disabled={!!busy||tooSmall} className={`${btnPrimary} w-full`}>{busy===p.code?"Starting your trial…":`Start ${p.name} trial →`}</button>
      </div>})}</div>
    <div className="mw-plan-back"><button onClick={onBack} className={btnGhost}>← Back to restaurant</button></div>
  </div>;
}
