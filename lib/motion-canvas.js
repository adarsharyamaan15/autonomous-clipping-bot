/* Studio's fixed, offline scene renderer. Model output is data, never code. */
window.createStudioMotion = function (canvas, spec) {
  const c = canvas.getContext("2d"),
    W = canvas.width,
    H = canvas.height;
  const wide = W > H,
    margin = W * 0.075,
    contentW = W - margin * 2;
  const accent = "#DFFF77",
    white = "#F5F3EC",
    ink = "#101214";
  const { scene, timed, hasMedia } = spec;
  const style = scene.motionStyle || (hasMedia ? "editorial" : "kinetic");
  const title = TY.fit(c, scene.caption, contentW, wide ? 96 : 112, "Studio", {
    maxLines: 3,
    balance: true,
  });
  let three;
  if (style === "depth" && !hasMedia) {
    const T = window.THREE;
    const renderer = new T.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(W, H);
    const world = new T.Scene(),
      camera = new T.PerspectiveCamera(36, W / H, 0.1, 100);
    camera.position.set(0, 0, wide ? 7 : 11);
    const group = new T.Group();
    for (let i = 0; i < 3; i++) {
      const geometry = new T.BoxGeometry(2.4, 0.18, 1.8);
      const material = new T.MeshStandardMaterial({
        color: i === 1 ? accent : "#D8DCDF",
        roughness: 0.36,
        metalness: 0.35,
      });
      const mesh = new T.Mesh(geometry, material);
      mesh.position.y = (i - 1) * 0.45;
      group.add(mesh);
    }
    world.add(group, new T.HemisphereLight(0xffffff, 0x303842, 3));
    const light = new T.DirectionalLight(0xffffff, 4);
    light.position.set(3, 4, 5);
    world.add(light);
    three = { renderer, world, camera, group };
  }
  function text(s, x, y, size, color = white, align = "left") {
    TY.text(c, String(s), x, y, { size, fam: "Studio", color, align });
  }
  function panel(x, y, w, h, color) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, w, h, 18);
    c.fill();
  }
  function captions(t) {
    const words = timed.wordHighlights ? timed.words || [] : [];
    const active = words.findIndex((w) => t >= w.start && t < w.end);
    if (active >= 0) {
      const group = words.slice(
        Math.floor(active / 5) * 5,
        Math.floor(active / 5) * 5 + 5,
      );
      const fit = TY.fit(
        c,
        group.map((w) => w.text || w.word).join(" "),
        contentW,
        wide ? 44 : 56,
        "Studio",
        { maxLines: 2 },
      );
      let wordIndex = Math.floor(active / 5) * 5;
      fit.lines.forEach((s, i) => {
        const y = H * 0.84 + i * fit.size * 1.25;
        c.font = `${fit.size}px Studio`;
        const tw = c.measureText(s).width;
        panel(
          (W - tw) / 2 - 20,
          y - fit.size,
          tw + 40,
          fit.size * 1.4,
          "#101214E8",
        );
        let left = (W - tw) / 2;
        for (const token of s.split(/\s+/)) {
          c.font = `${fit.size}px Studio`;
          const tokenWidth = c.measureText(token + " ").width;
          text(token, left, y, fit.size, wordIndex === active ? accent : white);
          left += tokenWidth;
          wordIndex++;
        }
      });
    } else if (!words.length) {
      const segment = (timed.segments || []).find(
        (s) => t >= s.start && t < s.end,
      );
      if (segment && segment.text !== scene.caption) {
        const fit = TY.fit(
          c,
          segment.text,
          contentW,
          wide ? 38 : 47,
          "Studio",
          { maxLines: 3 },
        );
        fit.lines.forEach((s, i) => {
          const y = H * 0.82 + i * fit.size * 1.3;
          c.font = `${fit.size}px Studio`;
          const tw = c.measureText(s).width;
          panel(
            (W - tw) / 2 - 15,
            y - fit.size,
            tw + 30,
            fit.size * 1.4,
            "#101214E8",
          );
          text(s, W / 2, y, fit.size, white, "center");
        });
      }
    }
  }
  function photoCard(t) {
    if (!spec.photo) return;
    const photo = spec.photo,
      ratio = photo.naturalWidth / photo.naturalHeight;
    const h = Math.min(H * 0.46, contentW / ratio),
      w = h * ratio;
    const spring = MO.spring(t, { duration: 0.62, bounce: 0.08 });
    const drift = MO.sineInOut(Math.min(1, t / timed.duration));
    c.save();
    c.translate(
      W * 0.5 + (drift - 0.5) * W * 0.025,
      H * 0.55 + (1 - spring) * H * 0.16,
    );
    c.rotate((1 - spring) * -0.075 + (drift - 0.5) * 0.035);
    c.scale(0.94 + 0.06 * spring, 0.94 + 0.06 * spring);
    c.fillStyle = "#10121466";
    c.fillRect(-w / 2 + 18, -h / 2 + 24, w + 12, h + 12);
    c.shadowColor = "#00000099";
    c.shadowBlur = 38;
    c.shadowOffsetY = 20;
    c.fillStyle = "#F5F3EC";
    c.fillRect(-w / 2 - 9, -h / 2 - 9, w + 18, h + 18);
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
    c.drawImage(photo, -w / 2, -h / 2, w, h);
    c.restore();
  }
  return {
    style,
    titleFits: title.ok,
    render(t) {
      c.clearRect(0, 0, W, H);
      if (!hasMedia) {
        c.fillStyle = ink;
        c.fillRect(0, 0, W, H);
      } else {
        if (spec.photo) StudioPresets.photo(c, timed.shotStyle || "photo-card", spec.photo, t, W, H, timed.duration);
        const grad = c.createLinearGradient(0, 0, 0, H * 0.55);
        grad.addColorStop(0, "#000000CE");
        grad.addColorStop(1, "#00000000");
        c.fillStyle = grad;
        c.fillRect(0, 0, W, H * 0.55);
      }
      const entry = MO.expoOut(MO.at(t, Math.max(0, timed.cueAt || 0), 0.42));
      const titleY = wide ? H * 0.17 : H * 0.16;
      title.lines.forEach((line, i) => {
        StudioPresets.text(c, timed.textAnimation || "rise", line, margin, titleY + i * title.size * 1.14, title.size,
          t - (timed.index === 0 ? -0.06 : timed.cueAt || 0) - i * .045,
          {color:white, accent, line:i});
      });
      if ((timed.effectAnimation || "underline") === "underline") {
        c.fillStyle = accent;
        c.fillRect(margin, titleY + title.lines.length * title.size * 1.14 - title.size * .65, Math.min(contentW*.3,210)*entry,5);
      } else StudioPresets.effect(c,timed.effectAnimation,t,W,H,accent,`SCENE ${timed.index+1}`);
      if (style === "evidence" && hasMedia) {
        const p = MO.smooth(MO.at(t, 0.35, 0.65));
        c.strokeStyle = accent;
        c.lineWidth = 4;
        const x = W * 0.18,
          y = H * 0.4,
          w = W * 0.64,
          h = H * 0.26;
        c.setLineDash([2 * (w + h) * p, 2 * (w + h)]);
        c.strokeRect(x, y, w, h);
        c.setLineDash([]);
        if ((scene.sourceIds || []).length)
          text(
            scene.sourceIds.join(" · "),
            margin,
            H * 0.76,
            wide ? 28 : 34,
            accent,
          );
      }
      if (!hasMedia && style === "diagram") {
        const labels = (scene.motionLabels || []).slice(0, 3);
        labels.forEach((label, i) => {
          const y = H * (0.4 + i * 0.11),
            p = MO.smooth(MO.at(t, 0.2 + i * 0.25, 0.45));
          panel(margin + (1 - p) * W * 0.08, y, contentW, H * 0.078, "#24292C");
          const fit = TY.fit(
            c,
            label,
            contentW - 80,
            wide ? 40 : 52,
            "Studio",
            { maxLines: 1 },
          );
          text(fit.lines[0], margin + 35, y + H * 0.05, fit.size, white);
          if (i < labels.length - 1) {
            c.strokeStyle = accent;
            c.lineWidth = 4;
            c.beginPath();
            c.moveTo(W / 2, y + H * 0.078);
            c.lineTo(
              W / 2,
              y + H * 0.078 + H * 0.032 * MO.at(t, 0.45 + i * 0.25, 0.3),
            );
            c.stroke();
          }
        });
      } else if (three) {
        three.group.rotation.set(
          0.35 + 0.1 * MO.sineInOut(Math.min(1, t / timed.duration)),
          0.3 + t * 0.12,
          0.06,
        );
        three.group.children.forEach(
          (m, i) =>
            (m.position.y =
              (i - 1) * (0.4 + 0.45 * MO.smooth(MO.at(t, 0.5, 1.2)))),
        );
        three.renderer.render(three.world, three.camera);
        c.drawImage(three.renderer.domElement, 0, H * 0.1);
        text("ILLUSTRATION", margin, H * 0.76, wide ? 24 : 30, "#9CA6AD");
      } else if (!hasMedia) {
        const key =
          (scene.motionLabels || [])[0] ||
          scene.cueWord ||
          scene.caption.replace(/^step\s*\d+\s*:\s*/i, "");
        const fit = TY.fit(c, key, contentW, wide ? 140 : 170, "Studio", {
          maxLines: 3,
          balance: true,
        });
        fit.lines.forEach((s, i) =>
          TY.rise(
            c,
            s,
            W / 2,
            H * 0.48 + i * fit.size * 1.1,
            MO.at(t, 0.12 + i * 0.07, 0.45),
            { size: fit.size, fam: "Studio", color: accent, align: "center" },
          ),
        );
      }
      captions(t);
    },
    dispose() {
      if (three) {
        three.world.traverse((o) => {
          o.geometry?.dispose();
          o.material?.dispose();
        });
        three.renderer.dispose();
      }
    },
  };
};
