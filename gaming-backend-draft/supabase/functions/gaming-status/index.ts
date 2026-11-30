Deno.serve(async (request: Request) => {
  const headers = { "Cache-Control": "no-store" };
  if (request.method !== "GET") {
    return Response.json(
      { error: "method_not_allowed" },
      { status: 405, headers: { ...headers, Allow: "GET" } },
    );
  }

  const slug = new URL(request.url).searchParams.get("restaurant");
  if (!slug || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)) {
    return Response.json({ error: "invalid_restaurant" }, { status: 400, headers });
  }

  if (Deno.env.get("MENU_WAVE_GAMING_STATUS_ENABLED") !== "true") {
    return Response.json({ available: false }, { headers });
  }

  const base = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (base && key) {
    try {
      const result = await fetch(new URL("/rest/v1/rpc/menu_wave_gaming_status", base), {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ restaurant_slug: slug }),
        signal: AbortSignal.timeout(3000),
      });
      if (result.ok) {
        return Response.json({ available: (await result.json()) === true }, { headers });
      }
    } catch {
      // A gaming status failure must never spill over to ordering.
    }
  }
  return Response.json({ available: false }, { status: 503, headers });
});
