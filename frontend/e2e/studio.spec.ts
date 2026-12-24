import { test, expect, type Page } from "@playwright/test";
async function add(page: Page, name: string, index?: number) {
  if (index === undefined) {
    await page
      .getByRole("button", {
        name: /^(添加第一个练习组件|在第 \d+ 个位置添加组件)$/,
      })
      .last()
      .click();
  }
  else
    await page
      .getByRole("button", {
        name: `在第 ${index + 1} 个位置添加组件`,
        exact: true,
      })
      .click();
  await page
    .getByRole("dialog")
    .getByRole("button")
    .filter({ has: page.locator("strong", { hasText: name }) })
    .click();
}
async function instrument(page: Page) {
  await page.addInitScript(() => {
    const proto = AudioContext.prototype;
    const stats = {
      sources: 0,
      oscillators: 0,
      energy: 0,
      analyser: null as AnalyserNode | null,
      context: null as AudioContext | null,
    };
    (window as any).__audio = stats;
    const create = proto.createBufferSource;
    proto.createBufferSource = function () {
      stats.context = this;
      stats.sources++;
      return create.call(this);
    };
    const oscillator = proto.createOscillator;
    proto.createOscillator = function () {
      stats.oscillators++;
      return oscillator.call(this);
    };
    const analyser = proto.createAnalyser;
    proto.createAnalyser = function () {
      const a = analyser.call(this);
      stats.analyser = a;
      return a;
    };
    const mark = (buffer: AudioBuffer) => {
      const data = buffer.getChannelData(0);
      let peak = 0;
      for (let i = 0; i < data.length; i += 16)
        peak = Math.max(peak, Math.abs(data[i]));
      stats.energy = Math.max(stats.energy, peak);
      return buffer;
    };
    const copy = AudioBuffer.prototype.copyToChannel;
    AudioBuffer.prototype.copyToChannel = function (data, ...args) {
      stats.energy = Math.max(
        stats.energy,
        ...Array.from(data.slice(0, 100)).map(Math.abs),
      );
      return copy.call(this, data, ...args);
    };
    const decode = proto.decodeAudioData;
    proto.decodeAudioData = function (audioData, success, failure) {
      if (success)
        return decode.call(
          this,
          audioData,
          (buffer) => success(mark(buffer)),
          failure,
        );
      return decode.call(this, audioData).then(mark);
    };
  });
}
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
test("desktop: insertion, repeated blocks, sorting, audio, shared transport and persistence", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await instrument(page);
  await page.goto("/");
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await expect(page.locator("[data-block]")).toHaveCount(0);
  await expect(page.getByText("为这首歌添加练习组件")).toBeVisible();
  await page.screenshot({
    path: "test-results/desktop-empty.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "添加第一个练习组件" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({ path: "test-results/desktop-picker.png" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "添加第一个练习组件" }),
  ).toBeFocused();
  await add(page, "六弦琴房");
  await add(page, "和弦卡片");
  await add(page, "数字简谱", 1);
  await add(page, "节拍器");
  await add(page, "练习手记");
  await add(page, "练习手记");
  await expect(page.locator("[data-block]")).toHaveCount(6);
  expect(
    await page
      .locator("[data-block]")
      .evaluateAll((es) => es.map((e) => e.getAttribute("data-block"))),
  ).toEqual(["strings", "score", "chords", "metronome", "notes", "notes"]);
  await page.getByRole("button", { name: "弹第 6 弦 E2" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).__audio.sources))
    .toBeGreaterThan(0);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const a = (window as any).__audio.analyser;
        const d = new Float32Array(a.fftSize);
        a.getFloatTimeDomainData(d);
        return Math.max(...d.map(Math.abs));
      }),
    )
    .toBeGreaterThan(0.001);
  expect(
    await page.evaluate(() => (window as any).__audio.energy),
  ).toBeGreaterThan(0.1);
  const before = await page.evaluate(() => (window as any).__audio.sources);
  await page.getByRole("button", { name: "下扫", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).__audio.sources))
    .toBe(before + 6);
  await page.getByRole("button", { name: "Am", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "琴弦指法" })).toHaveValue(
    "Am",
  );
  await expect(
    page.getByRole("button", { name: "弹第 6 弦 不弹" }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "听听 Am" }).click();
  await expect(page.locator(".string-row.ringing")).toHaveCount(1);
  await page.getByRole("spinbutton", { name: "简谱速度" }).fill("120");
  await page.getByRole("button", { name: "跟着弹" }).click();
  await expect(page.locator(".score-note.active")).toHaveCount(1);
  const first = await page
    .locator(".score-note.active")
    .getAttribute("aria-label");
  await expect
    .poll(() => page.locator(".score-note.active").getAttribute("aria-label"))
    .not.toBe(first);
  await page.getByRole("button", { name: "开始节拍" }).click();
  await expect(page.locator(".pulses i.lit")).toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => (window as any).__audio.oscillators))
    .toBeGreaterThan(0);
  await page
    .getByRole("combobox", { name: "独立拍号", exact: true })
    .selectOption("3");
  await expect(page.locator(".pulses i")).toHaveCount(3);
  await page.getByRole("checkbox", { name: "首拍重音" }).uncheck();
  await page.getByRole("button", { name: "暂停节拍" }).click();
  await page.getByRole("button", { name: "暂停", exact: true }).click();
  await expect(page.locator(".score-note.active")).toHaveCount(0);
  await page
    .getByRole("textbox", { name: "练习手记" })
    .first()
    .fill("C → Am，每天慢练五分钟。");
  await expect(page.getByRole("button", { name: "声音设置" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "使用说明" })).toHaveCount(0);
  const handle = page
    .getByRole("button", { name: "拖动练习手记，也可按空格后用方向键排序" })
    .last();
  await handle.focus();
  for (const k of ["Space", "ArrowUp", "ArrowUp", "Space"]) {
    await page.keyboard.press(k);
    await page.waitForTimeout(
      500,
    ); /* Allow the keyboard sensor and its scroll animation to settle between keys. */
  }
  await page.waitForTimeout(350);
  expect(
    await page
      .locator("[data-block]")
      .evaluateAll((es) => es.map((e) => e.getAttribute("data-block"))),
  ).toEqual(["strings", "score", "chords", "notes", "metronome", "notes"]);
  await page.reload();
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await expect(page.locator("[data-block]")).toHaveCount(6);
  await expect(
    page.getByRole("textbox", { name: "练习手记" }).last(),
  ).toHaveValue("C → Am，每天慢练五分钟。");
  await expect(page.getByRole("combobox", { name: "琴弦指法" })).toHaveValue(
    "Am",
  );
  await expect(page.getByRole("slider", { name: "节拍速度" })).toHaveValue(
    "120",
  );
  await expect(
    page.getByRole("checkbox", { name: "首拍重音" }),
  ).not.toBeChecked();
  await page.getByRole("button", { name: "删除练习手记" }).first().click();
  await expect(page.locator("[data-block=notes]")).toHaveCount(1);
  await noOverflow(page);
  await page.screenshot({
    path: "test-results/desktop-board.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("mobile: touch sweep, touch sorting, repeated insertion, note persistence and no overflow", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await instrument(page);
  await page.goto("/");
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await page.screenshot({
    path: "test-results/mobile-empty.png",
    fullPage: true,
  });
  await noOverflow(page);
  await page.getByRole("button", { name: "添加第一个练习组件" }).tap();
  await page.screenshot({ path: "test-results/mobile-picker.png" });
  await page
    .getByRole("dialog")
    .getByRole("button")
    .filter({ has: page.locator("strong", { hasText: "六弦琴房" }) })
    .tap();
  await add(page, "和弦卡片");
  await add(page, "数字简谱");
  await add(page, "节拍器");
  await add(page, "练习手记");
  await noOverflow(page);
  const cdp = await context.newCDPSession(page);
  await page.locator(".string-bed").scrollIntoViewIfNeeded();
  const box = (await page.locator(".string-bed").boundingBox())!;
  const x = box.x + box.width / 2;
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y: box.y + 29 }],
  });
  for (let i = 1; i < 6; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: box.y + 29 + i * 38 }],
    });
    await page.waitForTimeout(40);
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect
    .poll(() => page.evaluate(() => (window as any).__audio.sources))
    .toBeGreaterThanOrEqual(6);
  // Drag the first card down over the next card using actual touch input.
  await page.locator("[data-block=strings]").scrollIntoViewIfNeeded();
  const h = (await page
    .locator("[data-block=strings] .drag-handle")
    .boundingBox())!;
  const target = (await page.locator("[data-block=chords]").boundingBox())!;
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: h.x + h.width / 2, y: h.y + h.height / 2 }],
  });
  for (let i = 1; i <= 12; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          x: h.x + h.width / 2,
          y: h.y + h.height / 2 + ((target.y - h.y + 80) * i) / 12,
        },
      ],
    });
    await page.waitForTimeout(40);
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForTimeout(400);
  expect(
    await page.locator("[data-block]").first().getAttribute("data-block"),
  ).toBe("chords");
  await page.getByRole("button", { name: "G", exact: true }).tap();
  await expect(page.getByRole("combobox", { name: "琴弦指法" })).toHaveValue(
    "G",
  );
  await page
    .getByRole("textbox", { name: "练习手记" })
    .fill("今天 G 和弦更清楚了。");
  await page.reload();
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await expect(page.getByRole("textbox", { name: "练习手记" })).toHaveValue(
    "今天 G 和弦更清楚了。",
  );
  await noOverflow(page);
  await page.screenshot({
    path: "test-results/mobile-board.png",
    fullPage: true,
  });
  await context.close();
});
test("corrupt storage recovers to a usable blank board", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await page.evaluate(() =>
    localStorage.setItem("yixian.studio.v1", "{ broken"),
  );
  await page.reload();
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await expect(
    page.getByRole("button", { name: "添加第一个练习组件" }),
  ).toBeVisible();
  await add(page, "数字简谱");
  await expect(page.locator("[data-block=score]")).toBeVisible();
});

test("a score plays once without scheduling an extra note and repeated scores keep their tune", async ({
  page,
}) => {
  await instrument(page);
  await page.goto("/");
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await add(page, "数字简谱");
  await add(page, "数字简谱");
  await page
    .getByRole("combobox", { name: "选择简谱" })
    .first()
    .selectOption("scale");
  await page.getByRole("spinbutton", { name: "简谱速度" }).first().fill("200");
  await page.getByRole("button", { name: "循环", exact: true }).first().click();
  await page.getByRole("button", { name: "跟着弹" }).first().click();
  await expect(
    page.getByRole("button", { name: "暂停", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "暂停", exact: true }),
  ).toHaveCount(0, { timeout: 10000 });
  expect(await page.evaluate(() => (window as any).__audio.sources)).toBe(16);
  await page.reload();
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await expect(
    page.getByRole("combobox", { name: "选择简谱" }).first(),
  ).toHaveValue("scale");
  await expect(
    page.getByRole("combobox", { name: "选择简谱" }).last(),
  ).toHaveValue("star");
  await expect(
    page.getByRole("button", { name: "循环", exact: true }).first(),
  ).toHaveAttribute("aria-pressed", "false");
});

test("quick add keeps all six choices on one row on narrow phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/");
  await page.getByRole("button", { name: "选择示例曲" }).click();
  const choices = page.locator(".quick-list button");
  await expect(choices).toHaveCount(6);
  const rows = await choices.evaluateAll((buttons) =>
    buttons.map((button) => button.getBoundingClientRect().top),
  );
  expect(new Set(rows).size).toBe(1);
  await noOverflow(page);
  await choices.last().click();
  await expect(page.getByRole("textbox", { name: "练习手记" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "选择示例曲" }).click();
  await expect(page.locator('[data-block="notes"]')).toHaveCount(1);
});
