async (page) => {
  const origin = new URL(page.url()).origin;
  if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(origin)) throw Error("Local app required");
  let readOnly = false;
  const writes = [];
  const base = { base_url: "https://ark.cn-beijing.volces.com", timeout_seconds: 60,
    project_name: "default", region: "cn-beijing", access_key_configured: true,
    secret_key_configured: true, api_key_configured: true, api_key_masked: "masked" };
  const providers = ["volcengine", "volcengine-d25", "volcengine-speech"].map(provider => ({ ...base, provider }));
  const model = { id: 7, provider: "volcengine-d25", model: "doubao-seedance-2-5",
    version: "ep-fixture", display_name: "D2.5", enabled: false, capability: "video", task_mode: "async",
    operation_codes: ["video.generate"], ability_codes: [], allowed_plans: [], pricing: { unit: "token" } };
  await page.route("**/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname;
    let data;
    if (path.endsWith("/admin/session")) data = {
      admin_user: { id: 1, status: "active" }, roles: [],
      permissions: readOnly ? ["admin.settings.read"] : ["admin.settings.read", "admin.settings.write", "admin.models.read", "admin.models.write"]
    };
    else if (path.endsWith("/admin/settings/providers")) data = providers;
    else if (path.endsWith("/admin/models")) data = { items: [model], total: 1 };
    else if (path.endsWith("/admin/models/7")) data = model;
    else if (path.endsWith("/admin/abilities")) data = [];
    else if (route.request().method() === "PUT") {
      writes.push({ path, body: route.request().postDataJSON() });
      data = providers[1];
    } else return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ json: { code: 0, data } });
  });
  const check = (condition, message) => { if (!condition) throw Error(message); };
  await page.goto(origin + "/providers");
  const row = page.getByRole("row").filter({ hasText: "火山方舟 · D2.5" });
  const edit = () => row.getByRole("button", { name: /编\s*辑/ }).click();
  const save = () => page.getByRole("button", { name: /^保\s*存$/ }).click();
  await edit();
  const dialog = page.getByRole("dialog");
  check(await dialog.getByLabel("Ark API Key", { exact: true }).inputValue() === "", "API Key must be blank on edit");
  await dialog.getByLabel("AccessKey", { exact: true }).fill("fixture-ak");
  await dialog.getByLabel("SecretKey", { exact: true }).fill("fixture-sk");
  await dialog.getByLabel("Ark API Key", { exact: true }).fill("fixture-ark");
  await save();
  await dialog.waitFor({ state: "hidden" });
  check(writes.length === 1 && writes[0].path.endsWith("/providers/volcengine-d25"), "Wrong credential account");
  check(writes[0].body.access_key === "fixture-ak" && writes[0].body.secret_key === "fixture-sk" &&
    writes[0].body.api_key === "fixture-ark", "Incomplete credential payload");
  await edit();
  await save();
  await dialog.waitFor({ state: "hidden" });
  check(writes.length === 2 && !["api_key", "access_key", "secret_key"].some(k => k in writes[1].body),
    "Blank fields must preserve stored credentials");
  await page.getByRole("row").filter({ hasText: "volcengine-speech" }).getByRole("button", { name: /编\s*辑/ }).click();
  check(await dialog.getByLabel("AccessKey", { exact: true }).count() === 0, "AK leaked to speech configuration");
  await page.goto(origin + "/models");
  await page.getByRole("row").filter({ hasText: "D2.5" }).getByRole("button", { name: /编\s*辑/ }).click();
  const endpoint = page.getByLabel("Version（方舟接入点 ID）", { exact: true });
  check(await endpoint.inputValue() === "ep-fixture", "Cannot inspect the bound D2.5 endpoint");
  await page.getByText("含输入视频(每秒积分)", { exact: true }).waitFor();
  await endpoint.fill("doubao-seedance-2-5");
  await page.getByText("请填写以 ep- 开头的完整接入点 ID").waitFor();
  readOnly = true;
  await page.goto(origin + "/providers");
  await row.waitFor();
  check(await row.getByRole("button", { name: /编\s*辑/ }).count() === 0, "Read-only user can edit");
  return "D2.5 admin regression passed";
}
