import { describe, it, expect } from "vitest";
import { renderOrigin } from "./render";

const req = (url) => new Request(url);

describe("renderOrigin", () => {
  it("renders local requests over plain http, even when the proxy said https", () => {
    expect(renderOrigin(req("https://localhost:3001/api/admin/quotations/1/pdf"))).toBe("http://127.0.0.1:3001");
    expect(renderOrigin(req("http://127.0.0.1:3000/x"))).toBe("http://127.0.0.1:3000");
  });
  it("keeps the site itself on https", () => {
    expect(renderOrigin(req("https://yaadigo.com/api/x"))).toBe("https://yaadigo.com");
  });
  it("never follows a forged host", () => {
    expect(renderOrigin(req("https://evil.example/api/x"))).toBe("https://yaadigo.com");
  });
});
