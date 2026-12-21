import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installerHtml } from "../src/installer/ui.js";

function startup(fetch: typeof globalThis.fetch, search = "", platform: NodeJS.Platform = "win32") {
  const elements = new Map<string, any>();
  let retry: any;
  const getElement = (id: string) => {
    let markup = "";
    if (!elements.has(id)) elements.set(id, {
      get innerHTML() { return markup; },
      set innerHTML(value: string) {
        markup = value;
        if (id === "content") elements.delete("page-error");
      },
      textContent: "", value: "", disabled: false, onclick: null, style: {},
      after: (element: any) => { retry = element; },
      querySelector: () => null,
      insertBefore: (element: any) => elements.set(element.id, element),
      remove: () => elements.delete(id),
    });
    return elements.get(id);
  };
  const html = installerHtml("test-session-token", platform);
  const script = html.match(/<script>([\s\S]*?)<\/script>/)![1]!;
  runInNewContext(script, {
    document: {
      getElementById: (id: string) => id === "page-error" ? elements.get(id) : getElement(id),
      createElement: () => ({ className: "", textContent: "", disabled: false }),
      querySelectorAll: () => [],
    },
    location: { search }, URLSearchParams, AbortController,
    setTimeout, clearTimeout, fetch,
  });
  return { elements, retry: () => retry };
}

describe("installer startup", () => {
  afterEach(() => vi.useRealTimers());

  it.each(["linux", "win32"] as const)("provides the appropriate browser certificate workflow on %s", async platform => {
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({
      id: "test-job", state: "succeeded", events: [], result: {
        adminUrl: "https://localhost:8451", webtakUrl: "https://localhost:8443", clientConnection: "localhost:8089:ssl", artifacts: [],
        credentials: { sharedCertificatePassword: "synthetic", users: [{ name: "testadmin", administrator: true, certificatePassword: "synthetic" }] },
      },
    }) }) as Response);
    const page = startup(fetch, "?job=test-job", platform);
    await vi.waitFor(() => expect(page.elements.get("deployActions").innerHTML).toContain("Private downloads"));
    const html = page.elements.get("deployActions").innerHTML;
    if (platform === "linux") {
      expect(html).toContain("Download deployment CA");
      expect(html).toContain("testadmin.p12?token=");
      expect(html).not.toContain("Install for Chrome / Windows");
    } else {
      expect(html).toContain("Install for Chrome / Windows");
      expect(html).not.toContain("Download deployment CA");
    }
  });

  it("ends a stalled readiness check and allows retry without reloading", async () => {
    vi.useFakeTimers();
    let stalled = true;
    const fetch = vi.fn(async (path, options) => {
      if (stalled) return new Promise<Response>((_resolve, reject) => {
        options.signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
      return { ok: true, json: async () => path === "/api/system"
        ? { dockerReady: true, dockerVersion: "test", cpu: 4, memoryGiB: 16 } : [] } as Response;
    });
    const page = startup(fetch);
    expect(page.elements.get("next").disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(page.elements.get("page-error").textContent).toContain("timed out");
    expect(page.retry().disabled).toBe(false);
    stalled = false;
    await page.retry().onclick();
    expect(page.elements.has("page-error")).toBe(false);
    expect(page.elements.get("next").disabled).toBe(false);
  });

  it("enables navigation even while recovery discovery is still pending", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async (path, options) => {
      if (path === "/api/recoveries") return new Promise<Response>((_resolve, reject) => {
        options.signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
      return { ok: true, json: async () => ({ dockerReady: true, cpu: 4, memoryGiB: 16 }) } as Response;
    });
    const page = startup(fetch);
    await vi.advanceTimersByTimeAsync(0);
    const next = page.elements.get("next");
    expect(next.disabled).toBe(false);
    expect(next.onclick).toBeTypeOf("function");
    next.onclick();
    expect(page.elements.get("content").innerHTML).toContain("Select your TAK package");
    await vi.advanceTimersByTimeAsync(15_000);
    expect(page.elements.has("page-error")).toBe(false);
  });

  it("restores package controls after inspection times out", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async (path, options) => {
      if (path === "/api/package/upload") return new Promise<Response>((_resolve, reject) => {
        options.signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
      return { ok: true, json: async () => path === "/api/system"
        ? { dockerReady: true, cpu: 4, memoryGiB: 16 } : [] } as Response;
    });
    const page = startup(fetch);
    await vi.advanceTimersByTimeAsync(0);
    page.elements.get("next").onclick();
    page.elements.get("zipFile").files = [{ name: "example.zip", size: 100 }];
    const inspecting = page.elements.get("zipFile").onchange();
    expect(page.elements.get("browse").disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(480_000);
    await inspecting;
    expect(page.elements.get("page-error").textContent).toContain("timed out");
    expect(page.elements.get("zipFile").disabled).toBe(false);
    expect(page.elements.get("browse").disabled).toBe(false);
    expect(page.elements.get("next").disabled).toBe(true);
  });

  it("inspects dropped ZIPs automatically and blocks unsupported packages", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async (path) => ({ ok: true, json: async () => {
      if (path === "/api/system") return { dockerReady: true, cpu: 4, memoryGiB: 16 };
      if (path === "/api/package/upload") return {
        path: "C:/packages/example.zip", version: "5.5", supported: false,
        reason: "Select TAK Server 5.x starting at 5.6.", entryCount: 99, sha256: "synthetic-hash",
      };
      return [];
    } }) as Response);
    const page = startup(fetch);
    await vi.advanceTimersByTimeAsync(0);
    page.elements.get("next").onclick();
    const zone = page.elements.get("dropZone");
    zone.classList = { remove: vi.fn() };
    const drop = (name: string) => zone.ondrop({ preventDefault: vi.fn(), dataTransfer: { files: [{ name, size: 9 }] } });
    await drop("example.txt");
    expect(page.elements.get("zipStatus").textContent).toContain("one nonempty");
    expect(page.elements.get("next").disabled).toBe(true);
    await drop("example.ZIP");
    expect(fetch.mock.calls.filter(([path]) => path === "/api/package/upload")).toHaveLength(1);
    expect(page.elements.get("content").innerHTML).toContain("Blocked");
    expect(page.elements.get("next").disabled).toBe(true);
    expect(page.elements.get("zipFile").disabled).toBe(false);
  });

  it("offers diagnostics without completion retry when certificates were never created", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({
      id: "test-job", state: "failed", error: "Earlier deployment failed before certificates", events: [], retryCompletionAvailable: false,
    }) }) as Response);
    const page = startup(fetch, "?job=test-job");
    await vi.advanceTimersByTimeAsync(0);
    const actions = page.elements.get("deployActions").innerHTML;
    expect(actions).toContain("Download diagnostics");
    expect(actions).not.toContain('id="retryCompletion"');
    expect(actions).toContain("Earlier deployment failed");
  });
});
