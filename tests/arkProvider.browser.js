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
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.goto(origin + "/providers");
  const row = page.getByRole("row").filter({ hasText: "火山方舟 · D2.5" });
  const edit = () => row.getByRole("button", { name: "配置 AK / SK" }).click();
  const save = () => page.getByRole("button", { name: /^保\s*存$/ }).click();
  await edit();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("图片和视频送审使用 AK / SK", { exact: true }).waitFor();
  check(await dialog.getByText("真人素材库使用 AK/SK 签名").count() === 0, "Wrong account-specific material guidance");
  for (const label of ["Access Key ID（AK）", "Secret Access Key（SK）", "Ark API Key"]) {
    const field = dialog.getByLabel(label, { exact: true });
    const rect = await field.boundingBox();
    check(rect && rect.y >= 0 && rect.y + rect.height < 600, label + " must be visible without scrolling");
    check(await field.getAttribute("type") === "password", label + " must be masked");
  }
  check(await dialog.getByLabel("Ark API Key", { exact: true }).inputValue() === "", "API Key must be blank on edit");
  await dialog.getByLabel("Access Key ID（AK）", { exact: true }).fill("fixture-ak");
  await dialog.getByLabel("Secret Access Key（SK）", { exact: true }).fill("fixture-sk");
  await dialog.getByLabel("Ark API Key", { exact: true }).fill("fixture-ark");
  await save();
  await dialog.waitFor({ state: "hidden" });
  check(writes.length === 1 && writes[0].path.endsWith("/providers/volcengine-d25"), "Wrong credential account");
  check(writes[0].body.access_key === "fixture-ak" && writes[0].body.secret_key === "fixture-sk" &&
    writes[0].body.api_key === "fixture-ark", "Incomplete credential payload");
  await page.goto(origin + "/providers?provider=volcengine-d25");
  await dialog.getByLabel("Access Key ID（AK）", { exact: true }).waitFor();
  await save();
  await dialog.waitFor({ state: "hidden" });
  check(writes.length === 2 && !["api_key", "access_key", "secret_key"].some(k => k in writes[1].body),
    "Blank fields must preserve stored credentials");
  await page.getByRole("row").filter({ hasText: "volcengine-speech" }).getByRole("button", { name: /编\s*辑/ }).click();
  check(await dialog.getByLabel("Access Key ID（AK）", { exact: true }).count() === 0, "AK leaked to speech configuration");
  await page.goto(origin + "/models");
  await page.getByRole("row").filter({ hasText: "D2.5" }).getByRole("button", { name: /编\s*辑/ }).click();
  const endpoint = page.getByLabel("Version（方舟接入点 ID）", { exact: true });
  check(await endpoint.inputValue() === "ep-fixture", "Cannot inspect the bound D2.5 endpoint");
  await page.getByText("含输入视频(每秒积分)", { exact: true }).waitFor();
  await endpoint.fill("doubao-seedance-2-5");
  await page.getByText("请填写以 ep- 开头的完整接入点 ID").waitFor();
  const credentialLink = page.getByRole("link", { name: "配置 D2.5 的 AK、SK 和 Ark API Key" });
  check(await credentialLink.getAttribute("href") === "/providers?provider=volcengine-d25", "Model editing must link to its account");
  check(await credentialLink.getAttribute("target") === "_blank", "Keep unsaved model edits when opening credentials");
  readOnly = true;
  await page.goto(origin + "/providers?provider=volcengine-d25");
  await row.waitFor();
  await page.getByText("编辑 D2.5 凭证需要 Provider 配置的写入权限。").waitFor();
  check(await row.getByRole("button").count() === 0 && await dialog.count() === 0, "Read-only access to credentials");
  return "D2.5 admin regression passed";
}
