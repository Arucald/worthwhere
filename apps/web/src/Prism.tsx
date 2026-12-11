import { useEffect, useRef } from "react";
import * as T from "three";
import { colors } from "../../../packages/quotes/src/index";
import type { Ranked } from "../../../packages/quotes/src/index";
const usdShort = (x: number) => "$" + (x < 10 ? x.toFixed(2) : Math.round(x).toLocaleString("en-US"));
export default function Prism({
  rows,
  completed,
  english,
  cycle,
}: {
  rows: Ranked[];
  completed: boolean;
  english: boolean;
  cycle: number;
}) {
  const host = useRef<HTMLDivElement>(null),
    state = useRef({ rows, completed, english, cycle });
  state.current = { rows, completed, english, cycle };
  useEffect(() => {
    const el = host.current!;
    let renderer: T.WebGLRenderer;
    try {
      renderer = new T.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      el.hidden = true;
      return;
    }
    el.prepend(renderer.domElement);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setClearColor("#0B0E14", 1);
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    const scene = new T.Scene(),
      cam = new T.PerspectiveCamera(30, 1, 0.1, 100);
    cam.position.z = 13;
    const studio = new T.Scene();
    studio.background = new T.Color("#06080e");
    const box = new T.BoxGeometry(1, 1, 1);
    const add = (
      col: string,
      k: number,
      x: number,
      y: number,
      z: number,
      sx: number,
      sy: number,
      sz: number,
    ) => {
      const m = new T.Mesh(
        box,
        new T.MeshBasicMaterial({ color: new T.Color(col).multiplyScalar(k) }),
      );
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      studio.add(m);
    };
    add("#ffffff", 8, -5, 2, 4, 0.35, 8, 0.1);
    add("#ffffff", 1.2, 4, 3, 5, 0.25, 7, 0.1);
    add("#9fb0ff", 4, 6, 0, -3, 0.2, 6, 3);
    add("#b7a6ff", 2, 0, -6, 0, 8, 0.1, 1);
    add("#ffffff", 1.2, 0, 7, 0, 3, 0.1, 3);
    const pm = new T.PMREMGenerator(renderer),
      env = pm.fromScene(studio, 0.02);
    scene.environment = env.texture;
    pm.dispose();
    renderer.setScissorTest(false);
    const shape = new T.Shape(),
      h = Math.sqrt(3);
    shape.moveTo(-1, -h / 3);
    shape.lineTo(1, -h / 3);
    shape.lineTo(0, (2 * h) / 3);
    shape.closePath();
    const geo = new T.ExtrudeGeometry(shape, {
      depth: 2.5,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.07,
      bevelSegments: 6,
      curveSegments: 1,
    });
    geo.center();
    geo.computeVertexNormals();
    const mat = new T.MeshPhysicalMaterial({
      color: "#f4f6ff",
      transmission: 1,
      thickness: 0.6,
      ior: 1.5,
      roughness: 0,
      attenuationColor: new T.Color("#dfe5ff"),
      attenuationDistance: 12,
      clearcoat: 0.5,
      clearcoatRoughness: 0.03,
      iridescence: 0.4,
      iridescenceIOR: 1.3,
      iridescenceThicknessRange: [200, 700],
      envMapIntensity: 1,
    } as T.MeshPhysicalMaterialParameters);
    const prism = new T.Group();
    prism.add(new T.Mesh(geo, mat));
    prism.add(
      new T.LineSegments(
        new T.EdgesGeometry(geo, 40),
        new T.LineBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.8,
          blending: T.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    prism.rotation.set(0.16, -0.62, 0);
    scene.add(prism);
    const bgcanvas = document.createElement("canvas");
    bgcanvas.width = bgcanvas.height = 512;
    const ctx = bgcanvas.getContext("2d")!;
    ctx.fillStyle = "#0B0E14";
    ctx.fillRect(0, 0, 512, 512);
    const gradient = ctx.createRadialGradient(300, 220, 0, 300, 220, 260);
    gradient.addColorStop(0, "rgba(110,125,255,.5)");
    gradient.addColorStop(0.5, "rgba(80,60,190,.14)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 512, 512);
    for (const [px, alpha, w] of [
      [236, 0.1, 6],
      [330, 0.06, 20],
    ]) {
      ctx.save();
      ctx.translate(px, 260);
      ctx.scale(w / 150, 1);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 150);
      g.addColorStop(0, `rgba(200,210,255,${alpha})`);
      g.addColorStop(1, "rgba(200,210,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(-150, -150, 300, 300);
      ctx.restore();
    }
    const texture = new T.CanvasTexture(bgcanvas);
    texture.encoding = T.sRGBEncoding;
    const bg = new T.Mesh(
      new T.PlaneGeometry(100, 100),
      new T.MeshBasicMaterial({
        color: new T.Color("#0B0E14").convertSRGBToLinear(),
        toneMapped: false,
      }),
    );
    bg.position.z = -4.2;
    scene.add(bg);
    const glow = new T.Mesh(
      new T.PlaneGeometry(14, 14),
      new T.MeshBasicMaterial({ map: texture, toneMapped: false }),
    );
    glow.position.z = -4;
    scene.add(glow);
    scene.add(new T.AmbientLight(0xffffff, 0.3));
    const light = new T.DirectionalLight(0xffffff, 0.4);
    light.position.set(-4, 5, 6);
    scene.add(light);
    function beam(width: number, opacity: number) {
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 64;
      const x = c.getContext("2d")!,
        g = x.createLinearGradient(0, 0, 512, 0);
      g.addColorStop(0, "transparent");
      g.addColorStop(0.06, "white");
      g.addColorStop(0.85, "white");
      g.addColorStop(1, "transparent");
      x.fillStyle = g;
      x.fillRect(0, 0, 512, 64);
      x.globalCompositeOperation = "destination-in";
      const v = x.createLinearGradient(0, 0, 0, 64);
      v.addColorStop(0, "transparent");
      v.addColorStop(0.44, "white");
      v.addColorStop(0.56, "white");
      v.addColorStop(1, "transparent");
      x.fillStyle = v;
      x.fillRect(0, 0, 512, 64);
      const tex = new T.CanvasTexture(c),
        geometry = new T.PlaneGeometry(1, width);
      geometry.translate(0.5, 0, 0);
      const mesh = new T.Mesh(
        geometry,
        new T.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity,
          blending: T.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      scene.add(mesh);
      return mesh;
    }
    const incoming = beam(0.08, 1),
      inGlow = beam(0.34, 0.2);
    const beams = Array.from({ length: 4 }, () => ({
      core: beam(0.055, 1),
      glow: beam(0.34, 0.3),
      length: 0,
    }));
    let width = 1,
      height = 1,
      unit = 1,
      frame = 0,
      lastCycle = -1,
      start = performance.now();
    let visible = true;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    function fit() {
      width = el.clientWidth;
      height = el.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height);
      cam.aspect = width / height;
      cam.updateProjectionMatrix();
      unit = (2 * 13 * Math.tan(T.MathUtils.degToRad(15))) / height;
      prism.position.set((width * 0.3 - width / 2) * unit, 0, 0);
      prism.scale.setScalar(
        Math.max(
          0.5,
          Math.min(1.3, (Math.min(height * 0.42, width * 0.38) * unit) / 2.9),
        ),
      );
      glow.position.x = prism.position.x * 1.1;
      glow.scale.setScalar(prism.scale.x * 1.1);
    }
    const resize = new ResizeObserver(fit);
    resize.observe(el);
    fit();
    const observer = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    observer.observe(el);
    const tags = Array.from(el.querySelectorAll<HTMLDivElement>(".beam-label"));
    function draw(now: number) {
      frame = requestAnimationFrame(draw);
      if (!visible || document.hidden) return;
      const s = state.current;
      if (lastCycle !== s.cycle) {
        lastCycle = s.cycle;
        start = now;
        beams.forEach((b) => (b.length = 0));
      }
      const t = (now - start) / 1000;
      prism.rotation.y =
        -0.62 +
        (reduced.matches
          ? 0
          : Math.sin(t * 0.3) * 0.12 - 0.6 * Math.exp(-t * 5));
      const x = prism.position.x,
        y = prism.position.y,
        scale = prism.scale.x;
      incoming.position.set(x - 6, y - 0.15, 0);
      incoming.scale.x = 6;
      incoming.rotation.z = 0.025;
      inGlow.position.copy(incoming.position);
      inGlow.scale.copy(incoming.scale);
      inGlow.rotation.copy(incoming.rotation);
      beams.forEach((b, i) => {
        const q = s.rows[i];
        b.core.visible = b.glow.visible = !!q;
        if (!q) {
          if (tags[i]) tags[i].style.opacity = "0";
          return;
        }
        const angle = (width < 500 ? [0.42, 0.14, -0.14, -0.42] : [0.3, 0.1, -0.1, -0.3])[i];
        b.length = reduced.matches ? 1 : b.length + (1 - b.length) * 0.08;
        const length = Math.max(1.6, width * 0.45 * unit);
        const bx = x + 0.4 * scale;
        [b.core, b.glow].forEach((m) => {
          m.position.set(bx, y, 0);
          m.rotation.z = angle;
          m.scale.set(
            length * b.length,
            s.completed && i === 0 && q.eligible ? 1.8 : 1,
            1,
          );
          m.material.color.set(colors[q.issuer]);
          m.material.opacity =
            (m === b.core ? 1 : 0.3) * (i === 0 || !s.completed ? 1 : 0.65);
        });
        const pos = new T.Vector3(
          bx + Math.cos(angle) * length,
          y + Math.sin(angle) * length,
          0,
        ).project(cam);
        if (tags[i]) {
          tags[i].style.left = `${Math.min(width - (width < 500 ? 108 : 154), ((pos.x + 1) / 2) * width)}px`;
          tags[i].style.top = `${((-pos.y + 1) / 2) * height}px`;
          tags[i].style.opacity = String(b.length);
        }
      });
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
      renderer.render(scene, cam);
    }
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      observer.disconnect();
      scene.traverse((o) => {
        const m = o as T.Mesh;
        if (m.geometry) m.geometry.dispose();
        const materials = m.material
          ? Array.isArray(m.material)
            ? m.material
            : [m.material]
          : [];
        materials.forEach((x) => {
          const material = x as T.MeshBasicMaterial;
          material.map?.dispose();
          x.dispose();
        });
      });
      studio.traverse((o) => {
        const m = o as T.Mesh;
        m.geometry?.dispose();
        if (m.material) (m.material as T.Material).dispose();
      });
      env.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  return (
    <div className="prism" ref={host} aria-hidden="true">
      {Array.from({ length: 4 }, (_, i) => {
        const q = rows[i];
        return (
          <div className="beam-label" key={i}>
            {q && (
              <>
                <span
                  className="issuer-icon"
                  style={{ background: colors[q.issuer], boxShadow: `0 0 0 1.5px ${colors[q.issuer]}, 0 0 16px ${colors[q.issuer]}` }}
                >
                  {q.logo && (
                    <img src={import.meta.env.BASE_URL + q.logo} alt="" />
                  )}
                </span>
                <div>
                  <b>{q.issuer}</b>
                  <small>
                    <span className={q.reason === "whitelist" ? "" : "label-note"}>{q.reason === "whitelist"
                      ? english
                        ? "Whitelist only"
                        : "需白名单"
                      : completed && i === 0
                        ? english
                          ? "Most tokens"
                          : "到手最多"
                        : (q.lossUsd ?? 0) >= 0.005
                          ? english
                            ? "Fewer by"
                            : "少拿"
                          : english
                            ? "You get"
                            : "到手"}</span>{" "}
                    {q.reason !== "whitelist" && (!(completed && i === 0) && (q.lossUsd ?? 0) >= 0.005 ? usdShort(q.lossUsd!) : q.shares.toFixed(3))}
                  </small>
                </div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
