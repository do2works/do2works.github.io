;(() => {
  // 1. 滚动渐入
  const reveals = document.querySelectorAll(".reveal")
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("in")
            io.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.14 },
    )
    reveals.forEach((el) => io.observe(el))
  } else {
    reveals.forEach((el) => el.classList.add("in"))
  }

  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
    const ta = document.createElement("textarea")
    ta.value = text
    ta.style.position = "fixed"
    ta.style.opacity = "0"
    document.body.append(ta)
    ta.select()
    const ok = document.execCommand("copy")
    ta.remove()
    return ok
  }

  // 2. 真实 do2-motion 光标弧线、overlay.js 意图胶囊、点击波纹与 shot.js 相纸落角
  const stageCanvas = document.getElementById("stage-canvas")
  const trailCanvas = document.getElementById("trail-canvas")
  const trailCtx = trailCanvas.getContext("2d")
  const ripplesEl = document.getElementById("ripples")
  const pointerEl = document.getElementById("do2-pointer")
  const hudEl = document.getElementById("do2-hud")
  const hudTextEl = document.getElementById("hud-text")
  const hudGlintEl = document.getElementById("hud-glint")
  const shotFlashEl = document.getElementById("shot-flash")
  const shotCardEl = document.getElementById("shot-card")
  const shotScreenEl = document.getElementById("shot-screen")
  const shotSheenEl = document.getElementById("shot-sheen")
  const shotBadgeEl = document.getElementById("shot-badge")

  const clamp = (n, a = 0, b = 1) => Math.max(a, Math.min(b, n))
  const mix = (a, b, t) => a + (b - a) * t
  const ease = (t) => t * t * (3 - 2 * t)
  const cubic = (t) => 1 - (1 - t) ** 3

  const pen = { x: 180, y: 150, angle: 0, alpha: 0, scale: 1 }
  const hud = { x: 180, y: 150, vx: 0, vy: 0, alpha: 0 }
  const trail = []
  let flight = null
  let shotAnim = null
  let overlayVisible = true
  let lastFrame = performance.now()

  function canvasSize() {
    const rect = stageCanvas.getBoundingClientRect()
    return { w: Math.max(300, rect.width), h: Math.max(280, rect.height) }
  }

  function posOf(el, rx = 0.5, ry = 0.5) {
    const c = stageCanvas.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    return { x: r.left - c.left + r.width * rx, y: r.top - c.top + r.height * ry }
  }

  function setOverlayVisible(on) {
    overlayVisible = on
    if (!on) {
      pointerEl.style.opacity = "0"
      hudEl.style.opacity = "0"
      trail.length = 0
      trailCtx.clearRect(0, 0, trailCanvas.width, trailCanvas.height)
    }
  }

  function setHud(state, text) {
    hudEl.dataset.state = state
    hudTextEl.textContent = text
  }

  function spawnRipple(x, y) {
    const ring = document.createElement("div")
    ring.className = "do2-ring"
    const core = document.createElement("div")
    core.className = "do2-core"
    ripplesEl.append(ring, core)
    const rAnim = ring.animate(
      [
        { transform: `translate3d(${x}px, ${y}px, 0) scale(0.28)`, opacity: 0.82 },
        { transform: `translate3d(${x}px, ${y}px, 0) scale(1.18)`, opacity: 0 },
      ],
      { duration: 390, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    )
    const cAnim = core.animate(
      [
        { transform: `translate3d(${x}px, ${y}px, 0) scale(0.4)`, opacity: 0.68 },
        { transform: `translate3d(${x}px, ${y}px, 0) scale(1.12)`, opacity: 0 },
      ],
      { duration: 220, easing: "cubic-bezier(0.4, 0, 0.2, 1)" },
    )
    rAnim.onfinish = () => ring.remove()
    cAnim.onfinish = () => core.remove()
  }

  function flyTo(x, y, duration = 620, onArrive) {
    const from = { x: pen.x, y: pen.y }
    const dx = x - from.x
    const dy = y - from.y
    const d = Math.hypot(dx, dy)
    const sign = (dx >= 0 && dy <= 48) || (dx < 0 && dy < -48) ? 1 : -1
    const bend = d < 22 ? 0 : Math.min(64 / d, 0.22) * sign
    const c1 = { x: from.x + dx * 0.26 - dy * bend, y: from.y + dy * 0.26 + dx * bend }
    const c2 = { x: from.x + dx * 0.74 - dy * bend * 0.26, y: from.y + dy * 0.74 + dx * bend * 0.26 }
    flight = { from, c1, c2, to: { x, y }, start: performance.now(), duration, onArrive }
  }

  function sampleBezier(f, t) {
    const s = 1 - (1 - t) ** 1.38
    const u = clamp(s * s * s * (10 + s * (-15 + 6 * s)))
    const v = 1 - u
    const x = v * v * v * f.from.x + 3 * v * v * u * f.c1.x + 3 * v * u * u * f.c2.x + u * u * u * f.to.x
    const y = v * v * v * f.from.y + 3 * v * v * u * f.c1.y + 3 * v * u * u * f.c2.y + u * u * u * f.to.y
    const dtx = 3 * v * v * (f.c1.x - f.from.x) + 6 * v * u * (f.c2.x - f.c1.x) + 3 * u * u * (f.to.x - f.c2.x)
    const dty = 3 * v * v * (f.c1.y - f.from.y) + 6 * v * u * (f.c2.y - f.c1.y) + 3 * u * u * (f.to.y - f.c2.y)
    const angle = Math.hypot(dtx, dty) > 1e-4 ? Math.atan2(dty, dtx) * 0.14 : 0
    return { x, y, angle }
  }

  function triggerShotPreview() {
    const src = document.getElementById("mock-form-page")
    if (!src) return
    const clone = src.cloneNode(true)
    clone.removeAttribute("id")
    clone.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"))
    clone.style.margin = "0"
    shotScreenEl.querySelectorAll(".mock-page").forEach((n) => n.remove())
    shotScreenEl.prepend(clone)
    setHud("shot", "截取页面核对")
    shotAnim = { phase: "prep", start: performance.now() }
  }

  function refocusOverlay(alpha, scale, yOff) {
    for (const el of [pointerEl, hudEl]) {
      el.style.filter = alpha >= 0.999 ? "" : `opacity(${alpha.toFixed(3)}) blur(${(3.2 * (1 - alpha)).toFixed(2)}px)`
      el.style.translate = yOff ? `0 ${yOff.toFixed(2)}px` : ""
    }
    trailCanvas.style.opacity = String(alpha)
    pen.scale = scale
  }

  function resetShotDom() {
    shotAnim = null
    shotFlashEl.style.opacity = "0"
    shotCardEl.style.opacity = "0"
    shotBadgeEl.style.opacity = "0"
    shotSheenEl.style.opacity = "0"
    hudGlintEl.style.opacity = "0"
    refocusOverlay(1, 1, 0)
  }

  function tick(now) {
    const dt = clamp(now - lastFrame, 4, 40)
    lastFrame = now

    if (overlayVisible) {
      const { w, h } = canvasSize()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (trailCanvas.width !== Math.round(w * dpr) || trailCanvas.height !== Math.round(h * dpr)) {
        trailCanvas.width = Math.round(w * dpr)
        trailCanvas.height = Math.round(h * dpr)
        trailCtx.setTransform(dpr, 0, 0, dpr, 0, 0)
      }

      if (flight) {
        const t = clamp((now - flight.start) / flight.duration)
        const pt = sampleBezier(flight, t)
        pen.x = pt.x
        pen.y = pt.y
        pen.angle = mix(pen.angle, pt.angle, 0.25)
        const last = trail[trail.length - 1]
        if (!last || Math.hypot(pen.x - last.x, pen.y - last.y) > 4.5) {
          trail.push({ x: pen.x, y: pen.y, life: 1 })
        }
        if (t >= 1) {
          const cb = flight.onArrive
          flight = null
          if (cb) cb()
        }
      } else {
        pen.angle = mix(pen.angle, 0, 0.14)
      }

      pen.alpha = mix(pen.alpha, 1, 0.18)
      hud.alpha = mix(hud.alpha, 1, 0.16)

      const hudW = hudEl.offsetWidth || 136
      const targetX = clamp(pen.x + 16, 12, w - hudW - 12)
      const targetY = clamp(pen.y + 18, 12, h - 48)
      hud.vx = (hud.vx + (targetX - hud.x) * 0.016 * dt) * 0.76
      hud.vy = (hud.vy + (targetY - hud.y) * 0.016 * dt) * 0.76
      hud.x += hud.vx
      hud.y += hud.vy

      for (let i = trail.length - 1; i >= 0; i--) {
        trail[i].life -= dt / 340
        if (trail[i].life <= 0) trail.splice(i, 1)
      }
      trailCtx.clearRect(0, 0, w, h)
      if (trail.length >= 2) {
        trailCtx.lineCap = "round"
        trailCtx.strokeStyle = "rgba(46, 40, 32, 0.24)"
        for (let i = 1; i < trail.length; i++) {
          const a = trail[i - 1]
          const b = trail[i]
          const op = clamp(b.life) * 0.68
          trailCtx.globalAlpha = op
          trailCtx.lineWidth = 1.2 + op * 1.9
          trailCtx.beginPath()
          trailCtx.moveTo(a.x, a.y)
          trailCtx.lineTo(b.x, b.y)
          trailCtx.stroke()
        }
        trailCtx.globalAlpha = 1
      }

      if (shotAnim) {
        if (shotAnim.phase === "prep") {
          const p = clamp((now - shotAnim.start) / 92)
          const alpha = 1 - ease(p)
          refocusOverlay(alpha, mix(0.94, 1, alpha), -3 * (1 - alpha))
          if (p >= 1) shotAnim = { phase: "drop", start: now }
        } else {
          const p = clamp((now - shotAnim.start) / 1120)
          const exposure = cubic(clamp(p / 0.05))
          shotFlashEl.style.opacity = String(exposure * (1 - ease(clamp((p - 0.04) / 0.14))))
          const shrink = 1 - (1 - clamp((p - 0.06) / 0.4)) ** 5
          const slide = ease(clamp((p - 0.74) / 0.26))
          const scale = p < 0.06 ? mix(0.992, 0.955, cubic(p / 0.09)) : mix(0.955, 0.28, shrink) * mix(1, 0.86, slide)
          const tx = -18 * shrink + slide * 108
          const ty = -16 * shrink + slide * 6
          const angle = -1.8 * shrink + slide * 3.8
          shotCardEl.style.opacity = String(exposure * (1 - slide))
          shotCardEl.style.borderRadius = `${mix(10, 30, shrink)}px`
          shotCardEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) rotate(${angle}deg) scale(${scale})`

          const pop = clamp((p - 0.3) / 0.22)
          const size = pop < 0.65 ? mix(0.45, 1.12, cubic(pop / 0.65)) : mix(1.12, 1, ease((pop - 0.65) / 0.35))
          shotBadgeEl.style.opacity = String(cubic(clamp(pop / 0.5)) * (1 - slide))
          shotBadgeEl.style.transform = `scale(${size})`

          const light = clamp((p - 0.07) / 0.46)
          shotSheenEl.style.opacity = String(Math.sin(Math.PI * light) * 0.9)
          shotSheenEl.style.transform = `translateX(${mix(-58, 68, cubic(light))}%)`

          const shine = clamp((p - 0.38) / 0.46)
          hudGlintEl.style.opacity = String(Math.sin(Math.PI * shine) * 0.92)
          hudGlintEl.style.transform = `translateX(${mix(-110, 125, cubic(shine))}%)`

          const ret = cubic(clamp((p - 0.24) / 0.5))
          refocusOverlay(ret, mix(0.95, 1, ret), -2.5 * (1 - ret))

          if (p >= 1) resetShotDom()
        }
      }

      pointerEl.style.opacity = pen.alpha.toFixed(3)
      pointerEl.style.transform = `translate3d(${pen.x.toFixed(2)}px, ${pen.y.toFixed(2)}px, 0) rotate(${pen.angle.toFixed(4)}rad) scale(${pen.scale.toFixed(3)})`
      hudEl.style.opacity = hud.alpha.toFixed(3)
      hudEl.style.transform = `translate3d(${hud.x.toFixed(2)}px, ${hud.y.toFixed(2)}px, 0)`
    }

    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)

  // 4. 演示场景状态机
  const sceneConfigs = {
    auto: {
      tabTitle: "供应商报价登记表",
      url: "https://workspace.example.com/forms/vendor-quote",
      tabCount: "2 个标签页",
      model: "claude-sonnet-4",
      user: '<span class="inline-chip">Q4 采购清单</span>把报价填进当前表单，截图核对后停下来等我确认。',
      steps: ["读取报价单并定位表单字段", "依次填入供应商、金额与交付备注", "截图核对页面并暂停等待确认"],
      reply: "已填入 3 项报价字段并截图复核，未自动提交。检查无误后点击右下角「确认并提交」即可。",
      duration: "工作了 4.6s",
    },
    apps: {
      tabTitle: "哔哩哔哩 · 首页",
      url: "https://www.bilibili.com/",
      tabCount: "1 个标签页",
      model: "gpt-4.1",
      user: "帮我做一个小应用，把首页推荐流和推广藏起来，加个「专注模式」开关随时切换。",
      steps: ["分析首页结构并定位推荐与推广卡片", "生成「专注模式」小应用与顶部开关", "启用并点击验证页面切换效果"],
      reply: "小应用「专注模式」已启用，点击右上角开关或到 Apps 面板可随时切换。",
      duration: "工作了 3.2s",
    },
    mcp: {
      tabTitle: "订单管理后台",
      url: "https://ops.example.com/orders/4821",
      tabCount: "3 个标签页",
      model: "本机中继 · MCP",
      user: "通过 do2 MCP 拉取订单 #4821，写入本地报销表并在 Android 端打开审批页。",
      steps: ["Chrome · 提取订单 #4821 明细", "macOS 桌面 · 写入本地报销表格", "Android · 打开审批页等待核对"],
      reply: "三端联动已完成：订单明细已同步至本地表格，Android 审批页已就绪。",
      duration: "工作了 5.1s",
    },
  }

  const stageTabs = document.querySelectorAll("[data-scene]")
  const stagePanels = document.querySelectorAll("[data-scene-panel]")
  const tabTitleEl = document.getElementById("tab-title")
  const urlEl = document.getElementById("chrome-url")
  const spTabCountEl = document.getElementById("sp-tab-count")
  const spTabNameEl = document.getElementById("sp-tab-name")
  const spModelEl = document.getElementById("sp-model")
  const spUserEl = document.getElementById("sp-user")
  const spReplyEl = document.getElementById("sp-reply")
  const spFootEl = document.getElementById("sp-foot")
  const spProcDot = document.getElementById("sp-proc-dot")
  const spProcLabel = document.getElementById("sp-proc-label")
  const spSendIcon = document.getElementById("sp-send-icon")
  const rows = [document.getElementById("tr-1"), document.getElementById("tr-2"), document.getElementById("tr-3")]
  const rowTexts = [
    document.getElementById("tr-1-text"),
    document.getElementById("tr-2-text"),
    document.getElementById("tr-3-text"),
  ]
  const rowMetas = [
    document.getElementById("tr-1-meta"),
    document.getElementById("tr-2-meta"),
    document.getElementById("tr-3-meta"),
  ]

  let currentScene = "auto"
  let timers = []
  let autoRotateTimer = null
  const sceneOrder = ["auto", "apps", "mcp"]

  function clearTimers() {
    timers.forEach((id) => clearTimeout(id))
    timers = []
    flight = null
    resetShotDom()
  }

  function setRow(idx, state, timeText = "") {
    rows[idx].classList.toggle("active", state === "running")
    if (state === "running") {
      rowMetas[idx].innerHTML = '<span class="sp-process-dot pulse"></span>执行中'
    } else if (state === "done") {
      rowMetas[idx].textContent = timeText
    } else {
      rowMetas[idx].textContent = ""
    }
  }

  function setRunningUi(isRunning, count) {
    spProcDot.style.display = isRunning ? "inline-block" : "none"
    spProcLabel.textContent = isRunning ? `执行中 · ${count} 个步骤` : `已完成 · ${count} 个步骤`
    spSendIcon.textContent = isRunning ? "■" : "↑"
    spSendIcon.style.fontSize = isRunning ? "10px" : "14px"
    spReplyEl.style.opacity = isRunning ? "0.35" : "1"
    spFootEl.style.opacity = isRunning ? "0" : "1"
  }

  function runAutoScene() {
    setOverlayVisible(true)
    const vendor = document.getElementById("f-vendor")
    const amount = document.getElementById("f-amount")
    const note = document.getElementById("f-note")
    const submit = document.getElementById("f-submit")
    const status = document.getElementById("auto-status")

    vendor.textContent = "等待填入..."
    amount.textContent = "等待填入..."
    note.textContent = "等待填入..."
    ;[vendor, amount, note].forEach((el) => el.classList.remove("filling", "done"))
    submit.classList.remove("ready")
    status.textContent = "正在读取页面"
    setRunningUi(true, 1)
    setRow(0, "running")
    setRow(1, "idle")
    setRow(2, "idle")

    const p0 = posOf(document.getElementById("mock-form-page"), 0.25, 0.2)
    pen.x = p0.x
    pen.y = p0.y
    hud.x = p0.x + 16
    hud.y = p0.y + 18
    setHud("read", "读取表单结构")

    timers.push(
      setTimeout(() => {
        setRow(0, "done", "0.7s")
        setRow(1, "running")
        setRunningUi(true, 2)
        status.textContent = "自动填写中"
        const p1 = posOf(vendor, 0.42, 0.55)
        setHud("click", "点击供应商输入框")
        flyTo(p1.x, p1.y, 560, () => {
          spawnRipple(p1.x, p1.y)
          setHud("write", "填写供应商名称")
          vendor.classList.add("filling")
          vendor.textContent = "星河精密制造有限公司"
        })
      }, 820),
      setTimeout(() => {
        vendor.classList.remove("filling")
        vendor.classList.add("done")
        const p2 = posOf(amount, 0.48, 0.55)
        setHud("click", "定位报价总额")
        flyTo(p2.x, p2.y, 540, () => {
          spawnRipple(p2.x, p2.y)
          setHud("write", "填入含税报价")
          amount.classList.add("filling")
          amount.textContent = "¥ 48,600.00"
        })
      }, 1950),
      setTimeout(() => {
        amount.classList.remove("filling")
        amount.classList.add("done")
        const p3 = posOf(note, 0.36, 0.55)
        setHud("write", "补充交付周期与备注")
        flyTo(p3.x, p3.y, 560, () => {
          spawnRipple(p3.x, p3.y)
          note.classList.add("filling")
          note.textContent = "合同确认后 7 个工作日交付，含首年维保"
        })
      }, 3100),
      setTimeout(() => {
        note.classList.remove("filling")
        note.classList.add("done")
        setRow(1, "done", "2.6s")
        setRow(2, "running")
        setRunningUi(true, 3)
        status.textContent = "截图核对中"
        triggerShotPreview()
      }, 4250),
      setTimeout(() => {
        setRow(2, "done", "1.3s")
        setRunningUi(false, 3)
        status.textContent = "已填妥 · 等待你确认"
        submit.classList.add("ready")
        const p4 = posOf(submit, 0.4, 0.45)
        setHud("wait", "提交前等待你确认")
        flyTo(p4.x, p4.y, 520)
      }, 5600),
    )
  }

  function setAppsFocused(on) {
    document.getElementById("app-demo-shell").dataset.focused = String(on)
    document.getElementById("demo-focus-toggle").dataset.on = String(on)
  }

  function runAppsScene() {
    setOverlayVisible(true)
    setAppsFocused(false)
    setRunningUi(true, 1)
    setRow(0, "running")
    setRow(1, "idle")
    setRow(2, "idle")
    const toggleEl = document.getElementById("demo-focus-toggle")
    const start = posOf(document.getElementById("app-demo-shell"), 0.28, 0.55)
    pen.x = start.x
    pen.y = start.y
    hud.x = start.x + 16
    hud.y = start.y + 18
    setHud("read", "分析首页推荐流节点")

    timers.push(
      setTimeout(() => {
        setRow(0, "done", "0.9s")
        setRow(1, "running")
        setRunningUi(true, 2)
        setHud("write", "注入专注模式小应用")
      }, 950),
      setTimeout(() => {
        setRow(1, "done", "1.4s")
        setRow(2, "running")
        setRunningUi(true, 3)
        const pt = posOf(toggleEl, 0.55, 0.55)
        setHud("click", "开启专注模式验证")
        flyTo(pt.x, pt.y, 620, () => {
          spawnRipple(pt.x, pt.y)
          setAppsFocused(true)
        })
      }, 2000),
      setTimeout(() => {
        setRow(2, "done", "0.9s")
        setRunningUi(false, 3)
        setHud("read", "专注模式已生效")
      }, 2950),
    )
  }

  function runMcpScene() {
    setOverlayVisible(false)
    const lines = [document.getElementById("tl-1"), document.getElementById("tl-2"), document.getElementById("tl-3")]
    const nodes = [
      document.getElementById("dn-browser"),
      document.getElementById("dn-desktop"),
      document.getElementById("dn-phone"),
    ]

    function highlight(idx) {
      lines.forEach((l, i) => l.classList.toggle("lit", i <= idx))
      nodes.forEach((n, i) => {
        n.classList.toggle("active", i === idx)
        n.querySelector(".device-status").textContent = i < idx ? "已完成" : i === idx ? "执行中" : "已就绪"
      })
    }

    setRunningUi(true, 1)
    setRow(0, "running")
    setRow(1, "idle")
    setRow(2, "idle")
    highlight(0)

    timers.push(
      setTimeout(() => {
        setRow(0, "done", "1.5s")
        setRow(1, "running")
        setRunningUi(true, 2)
        highlight(1)
      }, 1300),
      setTimeout(() => {
        setRow(1, "done", "1.8s")
        setRow(2, "running")
        setRunningUi(true, 3)
        highlight(2)
      }, 2600),
      setTimeout(() => {
        setRow(2, "done", "1.8s")
        setRunningUi(false, 3)
        nodes.forEach((n) => {
          n.classList.add("active")
          n.querySelector(".device-status").textContent = "已完成"
        })
      }, 3900),
    )
  }

  function activateScene(name, manual = false) {
    currentScene = name
    clearTimers()
    if (manual && autoRotateTimer) {
      clearInterval(autoRotateTimer)
      autoRotateTimer = null
    }

    stageTabs.forEach((btn) => btn.setAttribute("aria-selected", String(btn.dataset.scene === name)))
    stagePanels.forEach((panel) => panel.classList.toggle("active", panel.dataset.scenePanel === name))
    document.getElementById("sp-nav-apps").classList.toggle("active", name === "apps")

    const cfg = sceneConfigs[name]
    tabTitleEl.textContent = cfg.tabTitle
    urlEl.textContent = cfg.url
    spTabCountEl.textContent = cfg.tabCount
    spTabNameEl.textContent = cfg.tabTitle
    spModelEl.textContent = cfg.model
    spUserEl.innerHTML = cfg.user
    spReplyEl.textContent = cfg.reply
    spFootEl.textContent = cfg.duration
    cfg.steps.forEach((text, i) => {
      rowTexts[i].textContent = text
    })

    if (name === "auto") runAutoScene()
    else if (name === "apps") runAppsScene()
    else runMcpScene()
  }

  stageTabs.forEach((btn) => {
    btn.addEventListener("click", () => activateScene(btn.dataset.scene, true))
  })

  document.getElementById("replay-btn").addEventListener("click", () => {
    activateScene(currentScene, true)
  })

  document.getElementById("demo-focus-toggle").addEventListener("click", () => {
    const shell = document.getElementById("app-demo-shell")
    setAppsFocused(shell.dataset.focused !== "true")
  })

  activateScene("auto")
  autoRotateTimer = setInterval(() => {
    const next = sceneOrder[(sceneOrder.indexOf(currentScene) + 1) % sceneOrder.length]
    activateScene(next)
  }, 8600)

  // 5. 命令行安装切换与复制
  const installBtns = document.querySelectorAll("[data-install]")
  const installPanes = document.querySelectorAll("[data-install-pane]")
  installBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.install
      installBtns.forEach((b) => b.setAttribute("aria-selected", String(b === btn)))
      installPanes.forEach((p) => p.classList.toggle("active", p.dataset.installPane === target))
    })
  })

  document.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const el = document.getElementById(btn.dataset.copy)
      if (!el) return
      const original = btn.textContent
      try {
        await copyText(el.textContent.trim())
        btn.textContent = "已复制 ✓"
        btn.classList.add("copied")
        setTimeout(() => {
          btn.textContent = original
          btn.classList.remove("copied")
        }, 1800)
      } catch {
        // 忽略剪贴板权限拒绝
      }
    })
  })
})()
