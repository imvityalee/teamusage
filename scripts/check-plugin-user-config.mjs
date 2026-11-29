// The userConfig rules of check-plugin.mjs: the Claude plugin's settings form asks for exactly these fields.

const MANIFEST = "plugin/.claude-plugin/plugin.json";
const USER_CONFIG = {
  server_url: { type: "string" },
  invite_code: { type: "string", required: true, sensitive: true },
  name: { type: "string", required: true },
  email: { type: "string", required: true },
  allow_insecure_http: { type: "boolean", default: false },
};

/** `uc`: the manifest's userConfig. Reports each field that is missing, unexpected or not as USER_CONFIG gives it. */
export function checkUserConfig(uc, fail) {
  for (const [key, spec] of Object.entries(USER_CONFIG)) {
    const o = uc[key];
    if (typeof o !== "object" || o === null) {
      fail(`${MANIFEST}: userConfig.${key} is missing`);
      continue;
    }
    if (o.type !== spec.type) fail(`${MANIFEST}: userConfig.${key} must have type ${spec.type}`);
    for (const f of ["title", "description"]) {
      if (typeof o[f] !== "string" || o[f] === "") fail(`${MANIFEST}: userConfig.${key} needs a ${f}`);
    }
    if ((o.required === true) !== (spec.required === true)) {
      fail(`${MANIFEST}: userConfig.${key} must ${spec.required ? "" : "not "}be required`);
    }
    if ((o.sensitive === true) !== (spec.sensitive === true)) {
      fail(`${MANIFEST}: userConfig.${key} must ${spec.sensitive ? "" : "not "}be sensitive`);
    }
    const wanted = "default" in spec ? `default to ${spec.default}` : "have no default";
    if (("default" in spec || "default" in o) && o.default !== spec.default) {
      fail(`${MANIFEST}: userConfig.${key} must ${wanted}`);
    }
  }
  for (const key of Object.keys(uc)) {
    if (!(key in USER_CONFIG)) fail(`${MANIFEST}: unexpected userConfig.${key}`);
  }
}
