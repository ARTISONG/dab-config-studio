import React, { useState, useMemo } from "react";

/* ---------- design tokens ---------- */
const T = {
  bg: "#F4F6F8",
  surface: "#FFFFFF",
  ink: "#17222E",
  sub: "#5B6B7B",
  line: "#E2E8EE",
  azure: "#0B62A4",
  azureSoft: "#E8F1F8",
  green: "#1E7F4F",
  greenSoft: "#E6F4EC",
  amber: "#B25E00",
  amberSoft: "#FFF4E3",
  red: "#B3261E",
  mono: "'JetBrains Mono','SFMono-Regular',Consolas,monospace",
  sans: "'IBM Plex Sans Thai','Sarabun','Noto Sans Thai',system-ui,sans-serif",
};

/* ---------- seed: จากไฟล์ dab-config.json ที่อัปโหลด ---------- */
const seedEntities = [
  {
    id: 1,
    name: "OrderSummary",
    description: "",
    source: { object: "chatbot.vOrderSummary", type: "view", objectDescription: "" },
    fields: [{ name: "Order_Number", alias: "", description: "", primaryKey: true, dataType: "" }],
    graphql: { enabled: true, singular: "OrderSummary", plural: "OrderSummaries" },
    rest: { enabled: true },
    mcp: true,
    role: "anonymous",
    actions: "read",
  },
];

const SQL_SCRIPT = `-- DAB Config Studio : ดึง schema + description จาก SQL Server
-- รันใน SSMS / Azure Data Studio แล้ว copy ผลลัพธ์ (JSON) มาวางในแอพ
SELECT
  s.name  AS [schema],
  o.name  AS [object],
  CASE o.type WHEN 'V' THEN 'view' ELSE 'table' END AS [type],
  CAST(ep.value  AS NVARCHAR(4000)) AS [objectDescription],
  c.name  AS [column],
  t.name  AS [dataType],
  CAST(epc.value AS NVARCHAR(4000)) AS [columnDescription],
  CASE WHEN ic.column_id IS NOT NULL THEN 1 ELSE 0 END AS [isPk]
FROM sys.objects o
JOIN sys.schemas s  ON s.schema_id = o.schema_id
JOIN sys.columns c  ON c.object_id = o.object_id
JOIN sys.types   t  ON t.user_type_id = c.user_type_id
LEFT JOIN sys.extended_properties ep
       ON ep.major_id = o.object_id AND ep.minor_id = 0 AND ep.name = 'MS_Description'
LEFT JOIN sys.extended_properties epc
       ON epc.major_id = o.object_id AND epc.minor_id = c.column_id AND epc.name = 'MS_Description'
LEFT JOIN sys.indexes i
       ON i.object_id = o.object_id AND i.is_primary_key = 1
LEFT JOIN sys.index_columns ic
       ON ic.object_id = i.object_id AND ic.index_id = i.index_id AND ic.column_id = c.column_id
WHERE o.type IN ('U','V')
  AND s.name NOT IN ('sys','INFORMATION_SCHEMA')
ORDER BY s.name, o.name, c.column_id
FOR JSON PATH;`;

/* ---------- auth provider info ---------- */
const AUTH_INFO = {
  Unauthenticated: {
    warn: true,
    hint: "⚠️ ไม่มี auth — ทุก request รันเป็น role anonymous เท่านั้น role อื่น (authenticated/custom) ใน permissions จะไม่ทำงานเลย เหมาะกับเครือข่ายภายใน/ทดสอบ",
  },
  Simulator: {
    warn: false,
    hint: "สำหรับทดสอบ role/permission ตอน dev — ไม่ต้อง config เพิ่ม แต่ใช้ได้เฉพาะ mode: development เท่านั้น (production จะ start ไม่ขึ้น)",
  },
  AppService: {
    warn: false,
    hint: "ไม่ต้องมี jwt block — แต่ต้อง deploy DAB บน Azure App Service และเปิด EasyAuth ที่ตัว App Service เพื่อให้ส่ง identity มาทาง header X-MS-CLIENT-PRINCIPAL",
  },
  StaticWebApps: {
    warn: false,
    hint: "ไม่ต้องมี jwt block — แต่ต้องตั้ง identity provider จริง (Azure AD, GitHub, Google ฯลฯ) ในไฟล์ staticwebapp.config.json ของ Static Web Apps เอง",
  },
  EntraID: {
    warn: false,
    hint: "ต้องกรอก jwt.audience + jwt.issuer ด้านล่าง — และฝั่ง Entra ต้องมี App Registration, ตั้ง accessTokenAcceptedVersion = 2, และ assign users/groups ให้ app roles ผ่าน Enterprise Application",
  },
  AzureAD: {
    warn: false,
    hint: "ชื่อเดิมของ EntraID (ยังใช้ได้) — ต้องกรอก jwt.audience + jwt.issuer เหมือนกัน แนะนำให้ใช้ชื่อ EntraID สำหรับ config ใหม่",
  },
  Custom: {
    warn: false,
    hint: "สำหรับ IdP ภายนอก (Auth0, Okta ฯลฯ) — ต้องกรอก jwt.audience + jwt.issuer และ IdP ต้องมี OpenID discovery endpoint ให้ DAB ดึง signing keys",
  },
};

/* ---------- helpers ---------- */
let idSeq = 100;
const nid = () => ++idSeq;

const inp = {
  width: "100%",
  boxSizing: "border-box",
  padding: "8px 10px",
  border: `1px solid ${T.line}`,
  borderRadius: 8,
  fontSize: 13,
  fontFamily: T.sans,
  color: T.ink,
  background: "#fff",
  outline: "none",
};
const lbl = { fontSize: 12, fontWeight: 600, color: T.sub, display: "block", marginBottom: 4 };

function Field({ label, children, hint }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <label style={lbl}>{label}</label>
      {children}
      {hint && <div style={{ fontSize: 11.5, color: T.sub, marginTop: 4 }}>{hint}</div>}
    </div>
  );
}

function Btn({ children, kind = "ghost", onClick, small }) {
  const base = {
    cursor: "pointer",
    border: "none",
    borderRadius: 8,
    fontFamily: T.sans,
    fontWeight: 600,
    fontSize: small ? 12 : 13.5,
    padding: small ? "5px 10px" : "9px 16px",
    transition: "opacity .15s",
  };
  const kinds = {
    primary: { background: T.azure, color: "#fff" },
    ghost: { background: T.azureSoft, color: T.azure },
    danger: { background: "#FBEAEA", color: T.red },
    plain: { background: "transparent", color: T.sub, border: `1px dashed ${T.line}` },
  };
  return (
    <button style={{ ...base, ...kinds[kind] }} onClick={onClick}>
      {children}
    </button>
  );
}

function Badge({ ok, textOk = "ครบ", textNo = "ยังขาด" }) {
  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 700,
        padding: "2px 8px",
        borderRadius: 20,
        background: ok ? T.greenSoft : T.amberSoft,
        color: ok ? T.green : T.amber,
        whiteSpace: "nowrap",
      }}
    >
      {ok ? textOk : textNo}
    </span>
  );
}

/* ---------- main ---------- */
export default function DabConfigStudio() {
  const [tab, setTab] = useState(0);
  const [copied, setCopied] = useState("");

  const [ds, setDs] = useState({
    server: "BA0645",
    database: "BACDEMO_PBI",
    user: "mcp_reader",
    useEnvPassword: true,
    envVarName: "DB_PASSWORD",
    plainPassword: "",
    encrypt: true,
    trustCert: true,
  });

  const [rt, setRt] = useState({
    restEnabled: true,
    restPath: "/api",
    gqlEnabled: true,
    gqlPath: "/graphql",
    mcpEnabled: true,
    mcpPath: "/mcp",
    mcpDescription: "",
    hostMode: "development",
    authProvider: "Unauthenticated",
    jwtAudience: "",
    jwtIssuer: "",
    dml: {
      "describe-entities": true,
      "create-record": false,
      "read-records": true,
      "update-record": false,
      "delete-record": false,
      "execute-entity": true,
      "aggregate-records": true,
    },
  });

  const [entities, setEntities] = useState(seedEntities);
  const [selId, setSelId] = useState(seedEntities[0].id);
  const [importText, setImportText] = useState("");
  const [importMsg, setImportMsg] = useState(null);

  const sel = entities.find((e) => e.id === selId) || null;

  /* ---- readiness score ---- */
  const readiness = useMemo(() => {
    let total = 0,
      done = 0;
    entities.forEach((e) => {
      total += 2; // entity desc + object desc
      if (e.description.trim()) done++;
      if (e.source.objectDescription.trim()) done++;
      e.fields.forEach((f) => {
        total++;
        if (f.description.trim()) done++;
      });
    });
    if (rt.mcpEnabled) {
      total++;
      if (rt.mcpDescription.trim()) done++;
    }
    return total ? Math.round((done / total) * 100) : 0;
  }, [entities, rt.mcpEnabled, rt.mcpDescription]);

  /* ---- entity mutations ---- */
  const patchEntity = (id, patch) =>
    setEntities((es) => es.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  const patchField = (eid, i, patch) =>
    setEntities((es) =>
      es.map((e) =>
        e.id === eid ? { ...e, fields: e.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) } : e
      )
    );

  const addEntity = () => {
    const e = {
      id: nid(),
      name: "NewEntity",
      description: "",
      source: { object: "dbo.NewTable", type: "table", objectDescription: "" },
      fields: [],
      graphql: { enabled: true, singular: "", plural: "" },
      rest: { enabled: true },
      mcp: true,
      role: "anonymous",
      actions: "read",
    };
    setEntities((es) => [...es, e]);
    setSelId(e.id);
  };

  /* ---- import parsers ---- */
  const doImport = () => {
    setImportMsg(null);
    let data;
    try {
      data = JSON.parse(importText.trim());
    } catch {
      setImportMsg({ ok: false, text: "อ่าน JSON ไม่ได้ — ตรวจว่าวางผลลัพธ์ครบทั้งก้อน (เริ่มด้วย [ หรือ { )" });
      return;
    }

    // case A: existing dab-config.json
    if (data && data.entities && !Array.isArray(data)) {
      const loaded = Object.entries(data.entities).map(([name, e]) => ({
        id: nid(),
        name,
        description: e.description || "",
        source: {
          object: e.source?.object || "",
          type: e.source?.type || "table",
          objectDescription: e.source?.["object-description"] || "",
        },
        fields: (e.fields || []).map((f) => ({
          name: f.name,
          alias: f.alias || "",
          description: f.description || "",
          primaryKey: !!f["primary-key"],
          dataType: "",
        })),
        graphql: {
          enabled: e.graphql?.enabled !== false,
          singular: e.graphql?.type?.singular || name,
          plural: e.graphql?.type?.plural || name + "s",
        },
        rest: { enabled: e.rest?.enabled !== false },
        mcp: e.mcp?.["dml-tools"] !== false,
        role: e.permissions?.[0]?.role || "anonymous",
        actions: (e.permissions?.[0]?.actions || [{ action: "read" }])
          .map((a) => (typeof a === "string" ? a : a.action))
          .join(","),
      }));
      setEntities(loaded);
      setSelId(loaded[0]?.id ?? null);
      setImportMsg({ ok: true, text: `โหลด dab-config เดิมสำเร็จ — ${loaded.length} entities` });
      setTab(2);
      return;
    }

    // case B: SQL FOR JSON PATH result
    if (Array.isArray(data) && data.length && data[0].column) {
      const groups = {};
      data.forEach((r) => {
        const key = `${r.schema}.${r.object}`;
        if (!groups[key]) groups[key] = { schema: r.schema, object: r.object, type: r.type, objDesc: r.objectDescription || "", cols: [] };
        groups[key].cols.push(r);
      });
      const loaded = Object.values(groups).map((g) => ({
        id: nid(),
        name: g.object.replace(/^v(?=[A-Z])/, ""),
        description: g.objDesc || "",
        source: { object: `${g.schema}.${g.object}`, type: g.type, objectDescription: g.objDesc || "" },
        fields: g.cols.map((c) => ({
          name: c.column,
          alias: "",
          description: c.columnDescription || "",
          primaryKey: c.isPk === 1,
          dataType: c.dataType || "",
        })),
        graphql: { enabled: true, singular: "", plural: "" },
        rest: { enabled: true },
        mcp: true,
        role: "anonymous",
        actions: "read",
      }));
      setEntities(loaded);
      setSelId(loaded[0]?.id ?? null);
      const withDesc = data.filter((r) => r.columnDescription).length;
      setImportMsg({
        ok: true,
        text: `นำเข้าสำเร็จ ${loaded.length} objects, ${data.length} columns — ดึง MS_Description มาได้ ${withDesc} คอลัมน์`,
      });
      setTab(2);
      return;
    }

    setImportMsg({ ok: false, text: "รูปแบบข้อมูลไม่ตรง — ต้องเป็นผลจาก SQL script ด้านบน หรือไฟล์ dab-config.json" });
  };

  /* ---- build output json ---- */
  const outputJson = useMemo(() => {
    const connParts = [
      `Server=${ds.server}`,
      `Database=${ds.database}`,
      `User ID=${ds.user}`,
      `Password=${ds.useEnvPassword ? `@env('${ds.envVarName}')` : ds.plainPassword || "***"}`,
      ds.encrypt ? "Encrypt=True" : "Encrypt=False",
      ds.trustCert ? "TrustServerCertificate=True" : null,
    ].filter(Boolean);

    const entObj = {};
    entities.forEach((e) => {
      const ent = {};
      if (e.description.trim()) ent.description = e.description.trim();
      ent.source = { object: e.source.object, type: e.source.type };
      if (e.source.objectDescription.trim()) ent.source["object-description"] = e.source.objectDescription.trim();
      if (e.fields.length) {
        ent.fields = e.fields.map((f) => {
          const o = { name: f.name };
          if (f.alias.trim()) o.alias = f.alias.trim();
          if (f.description.trim()) o.description = f.description.trim();
          if (f.primaryKey) o["primary-key"] = true;
          return o;
        });
      }
      ent.graphql = {
        enabled: e.graphql.enabled,
        type: { singular: e.graphql.singular || e.name, plural: e.graphql.plural || e.name + "s" },
      };
      ent.rest = { enabled: e.rest.enabled };
      if (!e.mcp) ent.mcp = { "dml-tools": false };
      ent.permissions = [
        { role: e.role, actions: e.actions.split(",").map((a) => ({ action: a.trim() })).filter((a) => a.action) },
      ];
      entObj[e.name] = ent;
    });

    const mcpBlock = {
      enabled: rt.mcpEnabled,
      path: rt.mcpPath,
      ...(rt.mcpDescription.trim() ? { description: rt.mcpDescription.trim() } : {}),
      "dml-tools": rt.dml,
    };

    return JSON.stringify(
      {
        $schema: "https://github.com/Azure/data-api-builder/releases/download/v2.0.9/dab.draft.schema.json",
        "data-source": { "database-type": "mssql", "connection-string": connParts.join(";") },
        runtime: {
          rest: { enabled: rt.restEnabled, path: rt.restPath, "request-body-strict": false },
          graphql: { enabled: rt.gqlEnabled, path: rt.gqlPath, "allow-introspection": true },
          mcp: mcpBlock,
          host: {
            cors: { origins: [], "allow-credentials": false },
            authentication: {
              provider: rt.authProvider,
              ...(["EntraID", "AzureAD", "Custom"].includes(rt.authProvider)
                ? { jwt: { audience: rt.jwtAudience || "<audience>", issuer: rt.jwtIssuer || "<issuer>" } }
                : {}),
            },
            mode: rt.hostMode,
          },
          telemetry: {
            "open-telemetry": {
              enabled: true,
              endpoint: "@env('OTEL_EXPORTER_OTLP_ENDPOINT')",
              headers: "@env('OTEL_EXPORTER_OTLP_HEADERS')",
              "service-name": "@env('OTEL_SERVICE_NAME')",
            },
          },
          health: { enabled: true, roles: [] },
        },
        entities: entObj,
      },
      null,
      2
    );
  }, [ds, rt, entities]);

  const copy = (text, tag) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(tag);
      setTimeout(() => setCopied(""), 1600);
    });
  };

  const download = () => {
    const blob = new Blob([outputJson], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "dab-config.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const tabs = [
    { n: "01", t: "เชื่อมต่อฐานข้อมูล", s: "Data Source" },
    { n: "02", t: "นำเข้าอัตโนมัติ", s: "Import from DB" },
    { n: "03", t: "Entities & Descriptions", s: "หัวใจของ MCP" },
    { n: "04", t: "Runtime & MCP Tools", s: "REST / GraphQL / MCP" },
    { n: "05", t: "Export", s: "dab-config.json" },
  ];

  const ringColor = readiness >= 80 ? T.green : readiness >= 40 ? T.amber : T.red;

  return (
    <div style={{ minHeight: "100vh", background: T.bg, fontFamily: T.sans, color: T.ink }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap');
        input:focus, textarea:focus, select:focus { border-color:${T.azure} !important; box-shadow:0 0 0 3px ${T.azureSoft}; }
        button:hover { opacity:.88; }
        ::placeholder { color:#9AA7B4; }
      `}</style>

      {/* header */}
      <header
        style={{
          display: "flex",
          alignItems: "center",
          gap: 20,
          padding: "16px 28px",
          background: T.surface,
          borderBottom: `1px solid ${T.line}`,
          position: "sticky",
          top: 0,
          zIndex: 5,
        }}
      >
        <div>
          <div style={{ fontSize: 19, fontWeight: 700, letterSpacing: "-0.02em" }}>
            DAB Config <span style={{ color: T.azure }}>Studio</span>
          </div>
          <div style={{ fontSize: 12, color: T.sub }}>
            สร้าง dab-config.json พร้อม description ครบทุกระดับ สำหรับ SQL MCP Server
          </div>
        </div>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: T.sub, letterSpacing: ".06em" }}>
              MCP READINESS
            </div>
            <div style={{ fontSize: 11.5, color: T.sub }}>
              description ที่กรอกแล้ว
            </div>
          </div>
          <div style={{ position: "relative", width: 54, height: 54 }}>
            <svg viewBox="0 0 40 40" style={{ width: 54, height: 54, transform: "rotate(-90deg)" }}>
              <circle cx="20" cy="20" r="16" fill="none" stroke={T.line} strokeWidth="4" />
              <circle
                cx="20"
                cy="20"
                r="16"
                fill="none"
                stroke={ringColor}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={`${(readiness / 100) * 100.5} 100.5`}
              />
            </svg>
            <div
              style={{
                position: "absolute",
                inset: 0,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 13,
                fontWeight: 700,
                fontFamily: T.mono,
                color: ringColor,
              }}
            >
              {readiness}%
            </div>
          </div>
        </div>
      </header>

      <div style={{ display: "flex", maxWidth: 1240, margin: "0 auto", gap: 22, padding: "22px 20px" }}>
        {/* tab rail */}
        <nav style={{ width: 218, flexShrink: 0 }}>
          {tabs.map((tb, i) => (
            <button
              key={i}
              onClick={() => setTab(i)}
              style={{
                display: "flex",
                gap: 10,
                width: "100%",
                textAlign: "left",
                alignItems: "baseline",
                border: "none",
                cursor: "pointer",
                padding: "12px 14px",
                marginBottom: 6,
                borderRadius: 10,
                background: tab === i ? T.surface : "transparent",
                boxShadow: tab === i ? "0 1px 4px rgba(23,34,46,.08)" : "none",
                borderLeft: `3px solid ${tab === i ? T.azure : "transparent"}`,
                fontFamily: T.sans,
              }}
            >
              <span style={{ fontFamily: T.mono, fontSize: 11, fontWeight: 600, color: tab === i ? T.azure : "#9AA7B4" }}>
                {tb.n}
              </span>
              <span>
                <span style={{ display: "block", fontSize: 13.5, fontWeight: 600, color: tab === i ? T.ink : T.sub }}>
                  {tb.t}
                </span>
                <span style={{ display: "block", fontSize: 11, color: "#9AA7B4" }}>{tb.s}</span>
              </span>
            </button>
          ))}
        </nav>

        {/* content */}
        <main style={{ flex: 1, minWidth: 0 }}>
          {/* ---------------- TAB 0 : data source ---------------- */}
          {tab === 0 && (
            <section style={card}>
              <h2 style={h2}>เชื่อมต่อฐานข้อมูล (mssql)</h2>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 18px" }}>
                <Field label="Server">
                  <input style={inp} value={ds.server} onChange={(e) => setDs({ ...ds, server: e.target.value })} />
                </Field>
                <Field label="Database">
                  <input style={inp} value={ds.database} onChange={(e) => setDs({ ...ds, database: e.target.value })} />
                </Field>
                <Field label="User ID">
                  <input style={inp} value={ds.user} onChange={(e) => setDs({ ...ds, user: e.target.value })} />
                </Field>
                <Field
                  label="Password"
                  hint={ds.useEnvPassword ? "ปลอดภัย: รหัสจะถูกอ่านจาก environment variable ตอน runtime" : "⚠️ รหัสแบบ plain text จะติดไปในไฟล์ config — ไม่แนะนำ"}
                >
                  <div style={{ display: "flex", gap: 8 }}>
                    {ds.useEnvPassword ? (
                      <input
                        style={{ ...inp, fontFamily: T.mono }}
                        value={ds.envVarName}
                        onChange={(e) => setDs({ ...ds, envVarName: e.target.value })}
                        placeholder="DB_PASSWORD"
                      />
                    ) : (
                      <input
                        style={inp}
                        type="password"
                        value={ds.plainPassword}
                        onChange={(e) => setDs({ ...ds, plainPassword: e.target.value })}
                        placeholder="รหัสผ่าน"
                      />
                    )}
                    <Btn small onClick={() => setDs({ ...ds, useEnvPassword: !ds.useEnvPassword })}>
                      {ds.useEnvPassword ? "@env()" : "plain"}
                    </Btn>
                  </div>
                </Field>
              </div>
              <div style={{ display: "flex", gap: 20, marginTop: 4 }}>
                <label style={chk}>
                  <input type="checkbox" checked={ds.encrypt} onChange={(e) => setDs({ ...ds, encrypt: e.target.checked })} /> Encrypt
                </label>
                <label style={chk}>
                  <input type="checkbox" checked={ds.trustCert} onChange={(e) => setDs({ ...ds, trustCert: e.target.checked })} /> TrustServerCertificate
                </label>
              </div>
              {ds.useEnvPassword && (
                <div style={note}>
                  ก่อน start ให้ตั้งค่า: <code style={code}>set {ds.envVarName}=รหัสจริง</code> (Windows) หรือ{" "}
                  <code style={code}>export {ds.envVarName}=รหัสจริง</code> (Linux/macOS) หรือใส่ในไฟล์ <code style={code}>.env</code>
                </div>
              )}
            </section>
          )}

          {/* ---------------- TAB 1 : import ---------------- */}
          {tab === 1 && (
            <>
              <section style={card}>
                <h2 style={h2}>ขั้นที่ 1 — รัน SQL script นี้ในฐานข้อมูลของคุณ</h2>
                <p style={p}>
                  Script จะดึงทุก table/view พร้อมคอลัมน์, ชนิดข้อมูล, primary key และ{" "}
                  <b>MS_Description ที่มีอยู่แล้วใน SQL Server</b> ออกมาเป็น JSON ก้อนเดียว
                  (ผลลัพธ์ใน SSMS จะเป็น 1 cell — คลิกที่ cell แล้ว copy ทั้งหมด)
                </p>
                <div style={{ position: "relative" }}>
                  <pre style={pre}>{SQL_SCRIPT}</pre>
                  <div style={{ position: "absolute", top: 10, right: 10 }}>
                    <Btn small kind="primary" onClick={() => copy(SQL_SCRIPT, "sql")}>
                      {copied === "sql" ? "คัดลอกแล้ว ✓" : "คัดลอก SQL"}
                    </Btn>
                  </div>
                </div>
              </section>

              <section style={card}>
                <h2 style={h2}>ขั้นที่ 2 — วางผลลัพธ์ที่นี่</h2>
                <p style={p}>
                  รองรับ 2 แบบ: ① JSON จาก script ด้านบน หรือ ② ไฟล์ <code style={code}>dab-config.json</code> เดิมทั้งไฟล์
                  (เพื่อโหลดมาแก้ต่อ)
                </p>
                <textarea
                  style={{ ...inp, minHeight: 140, fontFamily: T.mono, fontSize: 12 }}
                  placeholder='[{"schema":"chatbot","object":"vOrderSummary","type":"view",...}]'
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                />
                <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center" }}>
                  <Btn kind="primary" onClick={doImport}>
                    นำเข้าและสร้าง Entities อัตโนมัติ
                  </Btn>
                  {importMsg && (
                    <span style={{ fontSize: 13, fontWeight: 600, color: importMsg.ok ? T.green : T.red }}>
                      {importMsg.text}
                    </span>
                  )}
                </div>
              </section>
            </>
          )}

          {/* ---------------- TAB 2 : entities ---------------- */}
          {tab === 2 && (
            <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
              {/* entity list */}
              <div style={{ width: 210, flexShrink: 0 }}>
                <div style={{ ...card, padding: 12 }}>
                  {entities.map((e) => {
                    const fDone = e.fields.filter((f) => f.description.trim()).length;
                    const active = e.id === selId;
                    return (
                      <button
                        key={e.id}
                        onClick={() => setSelId(e.id)}
                        style={{
                          display: "block",
                          width: "100%",
                          textAlign: "left",
                          border: "none",
                          cursor: "pointer",
                          borderRadius: 8,
                          padding: "9px 10px",
                          marginBottom: 4,
                          background: active ? T.azureSoft : "transparent",
                          fontFamily: T.sans,
                        }}
                      >
                        <div style={{ fontSize: 13, fontWeight: 600, color: active ? T.azure : T.ink }}>{e.name}</div>
                        <div style={{ fontSize: 11, color: T.sub, fontFamily: T.mono }}>
                          {fDone}/{e.fields.length} fields
                        </div>
                      </button>
                    );
                  })}
                  <div style={{ marginTop: 8 }}>
                    <Btn small kind="plain" onClick={addEntity}>
                      + เพิ่ม entity
                    </Btn>
                  </div>
                </div>
              </div>

              {/* entity editor */}
              {sel ? (
                <div style={{ flex: 1, minWidth: 0 }}>
                  <section style={card}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
                      <h2 style={{ ...h2, margin: 0 }}>{sel.name}</h2>
                      <Badge ok={!!sel.description.trim() && !!sel.source.objectDescription.trim()} />
                      <div style={{ marginLeft: "auto" }}>
                        <Btn
                          small
                          kind="danger"
                          onClick={() => {
                            setEntities((es) => es.filter((x) => x.id !== sel.id));
                            setSelId(entities.find((x) => x.id !== sel.id)?.id ?? null);
                          }}
                        >
                          ลบ entity
                        </Btn>
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 18px" }}>
                      <Field label="ชื่อ Entity (ที่ agent จะเห็น)">
                        <input style={inp} value={sel.name} onChange={(e) => patchEntity(sel.id, { name: e.target.value })} />
                      </Field>
                      <Field label="Database object">
                        <div style={{ display: "flex", gap: 8 }}>
                          <input
                            style={{ ...inp, fontFamily: T.mono }}
                            value={sel.source.object}
                            onChange={(e) => patchEntity(sel.id, { source: { ...sel.source, object: e.target.value } })}
                          />
                          <select
                            style={{ ...inp, width: 120 }}
                            value={sel.source.type}
                            onChange={(e) => patchEntity(sel.id, { source: { ...sel.source, type: e.target.value } })}
                          >
                            <option value="table">table</option>
                            <option value="view">view</option>
                            <option value="stored-procedure">stored-procedure</option>
                          </select>
                        </div>
                      </Field>
                    </div>

                    <Field
                      label="Entity description — อธิบายเชิงธุรกิจว่า entity นี้คืออะไร ใช้ตอบคำถามแบบไหน"
                      hint='เช่น "สรุปคำสั่งซื้อรายออเดอร์ รวมยอดขาย จำนวนสินค้า และสถานะการจัดส่ง ใช้ตอบคำถามเกี่ยวกับยอดขายรายวัน/รายลูกค้า"'
                    >
                      <textarea
                        style={{ ...inp, minHeight: 56 }}
                        value={sel.description}
                        onChange={(e) => patchEntity(sel.id, { description: e.target.value })}
                      />
                    </Field>

                    <Field
                      label="Object description — อธิบาย database object เบื้องหลัง (แหล่งข้อมูล / join จากอะไร)"
                      hint='เช่น "View ที่ join ตาราง Orders, OrderItems, Customers — refresh แบบ real-time"'
                    >
                      <textarea
                        style={{ ...inp, minHeight: 48 }}
                        value={sel.source.objectDescription}
                        onChange={(e) => patchEntity(sel.id, { source: { ...sel.source, objectDescription: e.target.value } })}
                      />
                    </Field>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0 14px" }}>
                      <Field label="Role">
                        <input style={inp} value={sel.role} onChange={(e) => patchEntity(sel.id, { role: e.target.value })} />
                      </Field>
                      <Field label="Actions (คั่นด้วย , )" hint="view รองรับ read เท่านั้นถ้าไม่มี trigger">
                        <input style={{ ...inp, fontFamily: T.mono }} value={sel.actions} onChange={(e) => patchEntity(sel.id, { actions: e.target.value })} />
                      </Field>
                      <Field label="เปิดใช้">
                        <div style={{ display: "flex", gap: 12, paddingTop: 8 }}>
                          <label style={chk}>
                            <input type="checkbox" checked={sel.rest.enabled} onChange={(e) => patchEntity(sel.id, { rest: { enabled: e.target.checked } })} /> REST
                          </label>
                          <label style={chk}>
                            <input type="checkbox" checked={sel.graphql.enabled} onChange={(e) => patchEntity(sel.id, { graphql: { ...sel.graphql, enabled: e.target.checked } })} /> GraphQL
                          </label>
                          <label style={chk}>
                            <input type="checkbox" checked={sel.mcp} onChange={(e) => patchEntity(sel.id, { mcp: e.target.checked })} /> MCP
                          </label>
                        </div>
                      </Field>
                    </div>
                  </section>

                  {/* fields */}
                  <section style={card}>
                    <h2 style={h2}>Fields ({sel.fields.length})</h2>
                    <p style={p}>
                      กรอก description ให้ทุกคอลัมน์ — ระบุความหมาย หน่วย และค่าที่เป็นไปได้ เช่น{" "}
                      <i>"สถานะออเดอร์: P=รอชำระ, S=จัดส่งแล้ว, C=ยกเลิก"</i>
                    </p>
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                        <thead>
                          <tr>
                            {["PK", "Column", "Alias (ชื่อที่ expose)", "Description", ""].map((h) => (
                              <th key={h} style={th}>
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {sel.fields.map((f, i) => (
                            <tr key={i} style={{ borderTop: `1px solid ${T.line}` }}>
                              <td style={{ ...td, width: 34, textAlign: "center" }}>
                                <input type="checkbox" checked={f.primaryKey} onChange={(e) => patchField(sel.id, i, { primaryKey: e.target.checked })} />
                              </td>
                              <td style={{ ...td, width: 180 }}>
                                <div style={{ fontFamily: T.mono, fontSize: 12.5, fontWeight: 600 }}>{f.name}</div>
                                {f.dataType && <div style={{ fontFamily: T.mono, fontSize: 10.5, color: T.sub }}>{f.dataType}</div>}
                              </td>
                              <td style={{ ...td, width: 150 }}>
                                <input style={{ ...inp, padding: "6px 8px", fontSize: 12.5 }} value={f.alias} placeholder="(เว้นว่างได้)" onChange={(e) => patchField(sel.id, i, { alias: e.target.value })} />
                              </td>
                              <td style={td}>
                                <input
                                  style={{
                                    ...inp,
                                    padding: "6px 8px",
                                    fontSize: 12.5,
                                    borderColor: f.description.trim() ? T.line : "#F0C88C",
                                    background: f.description.trim() ? "#fff" : "#FFFBF3",
                                  }}
                                  value={f.description}
                                  placeholder="อธิบายความหมายของคอลัมน์นี้…"
                                  onChange={(e) => patchField(sel.id, i, { description: e.target.value })}
                                />
                              </td>
                              <td style={{ ...td, width: 40 }}>
                                <button
                                  onClick={() => patchEntity(sel.id, { fields: sel.fields.filter((_, j) => j !== i) })}
                                  style={{ border: "none", background: "none", color: T.sub, cursor: "pointer", fontSize: 15 }}
                                  title="ลบ field"
                                >
                                  ×
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <Btn
                        small
                        kind="plain"
                        onClick={() => patchEntity(sel.id, { fields: [...sel.fields, { name: "New_Column", alias: "", description: "", primaryKey: false, dataType: "" }] })}
                      >
                        + เพิ่ม field
                      </Btn>
                    </div>
                  </section>
                </div>
              ) : (
                <div style={{ ...card, flex: 1, color: T.sub }}>ยังไม่มี entity — กด "+ เพิ่ม entity" หรือไปที่ tab นำเข้าอัตโนมัติ</div>
              )}
            </div>
          )}

          {/* ---------------- TAB 3 : runtime ---------------- */}
          {tab === 3 && (
            <>
              <section style={card}>
                <h2 style={h2}>MCP Server</h2>
                <Field
                  label="MCP server description — instructions ที่ agent เห็นตอนเชื่อมต่อ"
                  hint='เช่น "MCP server สำหรับข้อมูลคำสั่งซื้อระบบ BACDEMO ใช้ตอบคำถามยอดขาย สถานะออเดอร์ และข้อมูลลูกค้า — วันที่ทั้งหมดอยู่ในโซนเวลา Asia/Bangkok"'
                >
                  <textarea style={{ ...inp, minHeight: 56 }} value={rt.mcpDescription} onChange={(e) => setRt({ ...rt, mcpDescription: e.target.value })} />
                </Field>
                <label style={{ ...lbl, marginTop: 4 }}>DML Tools ที่เปิดให้ agent ใช้</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  {Object.entries(rt.dml).map(([k, v]) => (
                    <label
                      key={k}
                      style={{
                        ...chk,
                        padding: "7px 12px",
                        borderRadius: 8,
                        background: v ? T.azureSoft : "#F0F2F5",
                        color: v ? T.azure : T.sub,
                        fontFamily: T.mono,
                        fontSize: 12,
                      }}
                    >
                      <input type="checkbox" checked={v} onChange={(e) => setRt({ ...rt, dml: { ...rt.dml, [k]: e.target.checked } })} /> {k}
                    </label>
                  ))}
                </div>
                <div style={note}>
                  แนะนำสำหรับ chatbot อ่านอย่างเดียว: เปิดเฉพาะ describe-entities, read-records, aggregate-records (และ execute-entity ถ้ามี stored procedure)
                </div>
              </section>

              <section style={card}>
                <h2 style={h2}>REST / GraphQL / Host</h2>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 18px" }}>
                  <Field label="REST">
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <label style={chk}>
                        <input type="checkbox" checked={rt.restEnabled} onChange={(e) => setRt({ ...rt, restEnabled: e.target.checked })} /> เปิด
                      </label>
                      <input style={{ ...inp, fontFamily: T.mono }} value={rt.restPath} onChange={(e) => setRt({ ...rt, restPath: e.target.value })} />
                    </div>
                  </Field>
                  <Field label="GraphQL">
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <label style={chk}>
                        <input type="checkbox" checked={rt.gqlEnabled} onChange={(e) => setRt({ ...rt, gqlEnabled: e.target.checked })} /> เปิด
                      </label>
                      <input style={{ ...inp, fontFamily: T.mono }} value={rt.gqlPath} onChange={(e) => setRt({ ...rt, gqlPath: e.target.value })} />
                    </div>
                  </Field>
                  <Field label="Host mode" hint={rt.hostMode === "development" ? "development เปิด Swagger/Nitro — เปลี่ยนเป็น production ก่อน deploy จริง" : ""}>
                    <select style={inp} value={rt.hostMode} onChange={(e) => setRt({ ...rt, hostMode: e.target.value })}>
                      <option value="development">development</option>
                      <option value="production">production</option>
                    </select>
                  </Field>
                  <Field label="Authentication provider">
                    <select style={inp} value={rt.authProvider} onChange={(e) => setRt({ ...rt, authProvider: e.target.value })}>
                      <option>Unauthenticated</option>
                      <option>Simulator</option>
                      <option>AppService</option>
                      <option>StaticWebApps</option>
                      <option>EntraID</option>
                      <option>AzureAD</option>
                      <option>Custom</option>
                    </select>
                  </Field>
                </div>

                {/* provider hint */}
                <div
                  style={{
                    ...note,
                    marginTop: 2,
                    background: AUTH_INFO[rt.authProvider].warn ? T.amberSoft : T.azureSoft,
                    color: AUTH_INFO[rt.authProvider].warn ? "#7A4A00" : "#134B75",
                  }}
                >
                  {AUTH_INFO[rt.authProvider].hint}
                </div>

                {/* Simulator + production = fail to start */}
                {rt.authProvider === "Simulator" && rt.hostMode === "production" && (
                  <div style={{ ...note, background: "#FBEAEA", color: T.red }}>
                    ⛔ Simulator ใช้ได้เฉพาะ mode: development — ค่าปัจจุบันจะทำให้ DAB start ไม่ขึ้น
                  </div>
                )}

                {/* jwt fields for providers that require them */}
                {["EntraID", "AzureAD", "Custom"].includes(rt.authProvider) && (
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 18px", marginTop: 14 }}>
                    <Field
                      label="jwt.audience (จำเป็น)"
                      hint={rt.authProvider === "Custom" ? "ค่า audience ที่ IdP ของคุณออกใน token" : 'Application ID URI เช่น api://<app-id> หรือ Client ID'}
                    >
                      <input
                        style={{
                          ...inp,
                          fontFamily: T.mono,
                          borderColor: rt.jwtAudience.trim() ? T.line : "#F0C88C",
                          background: rt.jwtAudience.trim() ? "#fff" : "#FFFBF3",
                        }}
                        placeholder={rt.authProvider === "Custom" ? "<api-audience>" : "api://xxxxxxxx-xxxx-xxxx"}
                        value={rt.jwtAudience}
                        onChange={(e) => setRt({ ...rt, jwtAudience: e.target.value })}
                      />
                    </Field>
                    <Field
                      label="jwt.issuer (จำเป็น)"
                      hint={
                        rt.authProvider === "Custom"
                          ? "URL ของ IdP ที่มี OpenID discovery endpoint"
                          : "ต้องเป็น v2.0 — และตั้ง accessTokenAcceptedVersion = 2 ใน app manifest มิฉะนั้นจะ 401 ทุก request"
                      }
                    >
                      <input
                        style={{
                          ...inp,
                          fontFamily: T.mono,
                          borderColor: rt.jwtIssuer.trim() ? T.line : "#F0C88C",
                          background: rt.jwtIssuer.trim() ? "#fff" : "#FFFBF3",
                        }}
                        placeholder={
                          rt.authProvider === "Custom"
                            ? "https://your-idp.example.com/"
                            : "https://login.microsoftonline.com/<tenant-id>/v2.0"
                        }
                        value={rt.jwtIssuer}
                        onChange={(e) => setRt({ ...rt, jwtIssuer: e.target.value })}
                      />
                    </Field>
                  </div>
                )}
              </section>
            </>
          )}

          {/* ---------------- TAB 4 : export ---------------- */}
          {tab === 4 && (
            <section style={card}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                <h2 style={{ ...h2, margin: 0 }}>dab-config.json</h2>
                <Badge ok={readiness === 100} textOk="description ครบ 100%" textNo={`description ${readiness}% — ยิ่งครบ agent ยิ่งแม่น`} />
                <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
                  <Btn onClick={() => copy(outputJson, "json")}>{copied === "json" ? "คัดลอกแล้ว ✓" : "คัดลอก JSON"}</Btn>
                  <Btn kind="primary" onClick={download}>
                    ดาวน์โหลดไฟล์
                  </Btn>
                </div>
              </div>
              <pre style={{ ...pre, maxHeight: 520 }}>{outputJson}</pre>
              <div style={note}>
                นำไฟล์ไปวางแทน dab-config.json เดิม แล้วรัน <code style={code}>dab validate</code> ก่อน{" "}
                <code style={code}>dab start</code> เพื่อตรวจความถูกต้อง
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

/* ---------- shared styles ---------- */
const card = {
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 14,
  padding: "20px 22px",
  marginBottom: 16,
};
const h2 = { fontSize: 15.5, fontWeight: 700, margin: "0 0 12px", letterSpacing: "-0.01em" };
const p = { fontSize: 13, color: T.sub, lineHeight: 1.6, margin: "0 0 12px" };
const pre = {
  background: "#0F1822",
  color: "#D7E3EE",
  fontFamily: T.mono,
  fontSize: 12,
  lineHeight: 1.55,
  padding: 16,
  borderRadius: 10,
  overflow: "auto",
  margin: 0,
  whiteSpace: "pre",
};
const chk = { display: "flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer", userSelect: "none" };
const note = {
  marginTop: 14,
  padding: "10px 14px",
  background: T.azureSoft,
  borderRadius: 10,
  fontSize: 12.5,
  color: "#134B75",
  lineHeight: 1.6,
};
const code = { fontFamily: T.mono, fontSize: 11.5, background: "rgba(11,98,164,.12)", padding: "1px 6px", borderRadius: 4 };
const th = {
  textAlign: "left",
  fontSize: 11,
  fontWeight: 700,
  color: T.sub,
  letterSpacing: ".04em",
  padding: "6px 8px",
};
const td = { padding: "7px 8px", verticalAlign: "middle" };
