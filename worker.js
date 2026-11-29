export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || "*";
    const corsOrigin = allowed === "*" || allowed === origin ? (allowed === "*" ? "*" : origin) : "null";
    const headers = {
      "Access-Control-Allow-Origin": corsOrigin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json; charset=utf-8"
    };
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (corsOrigin === "null") return new Response(JSON.stringify({error:"Origin not allowed"}), {status:403,headers});
    if (url.pathname === "/api/health") return new Response(JSON.stringify({ok:true}), {headers});

    if (url.pathname === "/api/image" && request.method === "POST") {
      if (!env.AI) return new Response(JSON.stringify({error:"Workers AI binding (AI) जोडिएको छैन।"}), {status:500,headers});
      try {
        const body = await request.json();
        const prompt = String(body.prompt || "").trim().slice(0, 2000);
        if (!prompt) return new Response(JSON.stringify({error:"Image prompt खाली छ।"}), {status:400,headers});
        const result = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", {
          prompt,
          num_steps: 4
        });
        const imageHeaders = new Headers(headers);
        imageHeaders.set("Content-Type", "image/png");
        imageHeaders.set("Cache-Control", "no-store");
        return new Response(result, {status:200, headers:imageHeaders});
      } catch (e) {
        return new Response(JSON.stringify({error:"Image बनाउन सकिएन: " + e.message}), {status:500,headers});
      }
    }

    if (url.pathname !== "/api/generate" || request.method !== "POST")
      return new Response(JSON.stringify({error:"Not found"}), {status:404,headers});
    if (!env.GEMINI_API_KEY) return new Response(JSON.stringify({error:"Server मा GEMINI_API_KEY Secret राखिएको छैन।"}), {status:500,headers});
    try {
      const body = await request.json();
      const prompt = String(body.prompt || "").slice(0, 12000);
      if (!prompt.trim()) return new Response(JSON.stringify({error:"Prompt खाली छ।"}), {status:400,headers});
      const model = env.GEMINI_MODEL || "gemini-3.8-flash";
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${env.GEMINI_API_KEY}`;
      const response = await fetch(endpoint, {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.8,maxOutputTokens:1800}})
      });
      const data = await response.json();
      if (!response.ok) return new Response(JSON.stringify({error:data.error?.message || "Gemini API request failed"}), {status:response.status,headers});
      const text = data.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("\n") || "";
      return new Response(JSON.stringify({text}), {headers});
    } catch (e) {
      return new Response(JSON.stringify({error:"Request process हुन सकेन: "+e.message}), {status:500,headers});
    }
  }
};
