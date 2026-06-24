import React, { useRef, useEffect, useState, useMemo } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Stars } from "@react-three/drei";
import * as THREE from "three";
import videojs from "video.js";
import "video.js/dist/video-js.css";

const channelCategories = [
  "All Channels", "Top News", "News", "Music", "Sports", "Auto", "Animation", 
  "Business", "Classic", "Comedy", "Cooking", "Culture", "Documentary", 
  "Education", "Entertainment", "Family", "General", "Kids", "Legislative", 
  "Lifestyle", "Movies", "Outdoor", "Relax", "Religious", "Series", 
  "Science", "Shop", "Travel", "Weather"
];

const countryColors = ["#00ffcc", "#ff007f", "#ff9900", "#cc00ff", "#33ff33", "#0066ff", "#ffff00", "#ff3333", "#ff00cc"];

const countryToTimeZoneMap = {
  in: "Asia/Kolkata", us: "America/New_York", gb: "Europe/London", fr: "Europe/Paris",
  de: "Europe/Berlin", jp: "Asia/Tokyo", cn: "Asia/Shanghai", br: "America/Sao_Paulo",
  ru: "Europe/Moscow", au: "Australia/Sydney", ca: "America/Toronto", za: "Africa/Johannesburg",
  kr: "Asia/Seoul", mx: "America/Mexico_City", es: "Europe/Madrid", it: "Europe/Rome",
  sa: "Asia/Riyadh", tr: "Europe/Istanbul", ar: "America/Argentina/Buenos_Aires", eg: "Africa/Cairo",
  id: "Asia/Jakarta", pk: "Asia/Karachi", ng: "Africa/Lagos", bd: "Asia/Dhaka",
  ph: "Asia/Manila", vn: "Asia/Ho_Chi_Minh", ir: "Asia/Tehran", th: "Asia/Bangkok",
  my: "Asia/Kuala_Lumpur", sg: "Asia/Singapore", nz: "Pacific/Auckland", nl: "Europe/Amsterdam",
  se: "Europe/Stockholm", no: "Europe/Oslo", fi: "Europe/Helsinki", dk: "Europe/Copenhagen",
  ch: "Europe/Zurich", be: "Europe/Brussels", at: "Europe/Vienna", pl: "Europe/Warsaw",
  ua: "Europe/Kyiv", gr: "Europe/Athens", pt: "Europe/Lisbon", ie: "Europe/Dublin",
  il: "Asia/Jerusalem", ae: "Asia/Dubai", co: "America/Bogota", pe: "America/Lima",
  cl: "America/Santiago", ve: "America/Caracas", native: "UTC"
};

function isPointInPolygon(point, vs) {
  const x = point[0], y = point[1];
  let inside = false;
  for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
    const xi = vs[i][0], yi = vs[i][1];
    const xj = vs[j][0], yj = vs[j][1];
    const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function Globe({ onHoverCountry, onClickCountry, onMapLoaded }) {
  const globeRef = useRef();
  const [globeTexture, setGlobeTexture] = useState(null);
  const geoJsonDataRef = useRef(null);
  const lastHoverTime = useRef(0);
  const { camera } = useThree();
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 4096;
    canvas.height = 2048;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    fetch("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/refs/heads/master/geojson/ne_110m_admin_0_countries.geojson")
      .then((res) => {
        if (!res.ok) throw new Error("Network response error");
        return res.json();
      })
      .then((data) => {
        geoJsonDataRef.current = data;
        onMapLoaded(true);

        data.features.forEach((feature, index) => {
          const geometry = feature.geometry;
          if (!geometry) return;

          ctx.fillStyle = countryColors[index % countryColors.length];
          ctx.strokeStyle = "rgba(0,0,0,0.7)";
          ctx.lineWidth = 2;

          const drawCoordinates = (coords) => {
            ctx.beginPath();
            coords.forEach((ring, i) => {
              const x = ((ring[0] + 180) / 360) * canvas.width;
              const y = ((90 - ring[1]) / 180) * canvas.height;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          };

          if (geometry.type === "Polygon") {
            drawCoordinates(geometry.coordinates[0]);
          } else if (geometry.type === "MultiPolygon") {
            geometry.coordinates.forEach((polygon) => {
              drawCoordinates(polygon[0]);
            });
          }
        });

        const texture = new THREE.CanvasTexture(canvas);
        texture.needsUpdate = true;
        setGlobeTexture(texture);
      })
      .catch((err) => console.error("Failed to compile layout asset:", err));
  }, [onMapLoaded]);

  useFrame(() => {
    if (globeRef.current) {
      globeRef.current.rotation.y += 0.0003; 
    }
  });

  const getGeoCoordinates = (event) => {
    const rect = event.nativeEvent.target.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    if (!globeRef.current || !geoJsonDataRef.current) return null;

    const meshes = globeRef.current.children;
    if (!meshes || meshes.length === 0) return null;

    const intersects = raycaster.intersectObject(meshes[0]);
    if (intersects.length > 0) {
      const localPoint = intersects[0].point.clone();
      localPoint.applyMatrix4(globeRef.current.matrixWorld.clone().invert());

      const radius = localPoint.length();
      const phi = Math.acos(localPoint.y / radius);
      const theta = Math.atan2(localPoint.z, -localPoint.x);

      const lat = 90 - (phi * 180) / Math.PI;
      let lon = (theta * 180) / Math.PI - 180;
      if (lon < -180) lon += 360;

      for (const feature of geoJsonDataRef.current.features) {
        const geom = feature.geometry;
        if (!geom) continue;

        const checkInRing = (ring) => isPointInPolygon([lon, lat], ring);

        let match = false;
        if (geom.type === "Polygon") {
          if (checkInRing(geom.coordinates[0])) match = true;
        } else if (geom.type === "MultiPolygon") {
          for (const poly of geom.coordinates) {
            if (checkInRing(poly[0])) { match = true; break; }
          }
        }

        if (match) {
          const code = (feature.properties.ISO_A2 || feature.properties.wb_a2 || feature.properties.postal || "").toLowerCase();
          return {
            name: feature.properties.NAME || feature.properties.name_long || "Unknown Target Location",
            code: code === "-99" ? "" : code
          };
        }
      }
    }
    return null;
  };

  return (
    <group 
      ref={globeRef} 
      onPointerMove={(e) => { 
        e.stopPropagation(); 
        const now = performance.now();
        if (now - lastHoverTime.current > 40) {
          lastHoverTime.current = now;
          const z = getGeoCoordinates(e); 
          onHoverCountry(z ? z : null, e.clientX, e.clientY); 
        }
      }} 
      onPointerDown={(e) => { e.stopPropagation(); const z = getGeoCoordinates(e); if (z) onClickCountry(z); }} 
      onPointerOut={() => onHoverCountry(null)}
    >
      <mesh>
        <sphereGeometry args={[2, 64, 64]} />
        <meshBasicMaterial color="#000000" visible={!globeTexture} />
      </mesh>
      {globeTexture && (
        <mesh>
          <sphereGeometry args={[2.008, 64, 64]} />
          <meshBasicMaterial map={globeTexture} depthWrite={true} />
        </mesh>
      )}
      <mesh>
        <sphereGeometry args={[2.015, 64, 64]} />
        <meshBasicMaterial 
          color="#00aaff" 
          transparent 
          opacity={0.2} 
          blending={THREE.AdditiveBlending}
          side={THREE.BackSide}
        />
      </mesh>
    </group>
  );
}

function App() {
  const playerRef = useRef(null);
  const videoContainerRef = useRef(null);
  
  const [currentChannel, setCurrentChannel] = useState(null);
  const [allFetchedChannels, setAllFetchedChannels] = useState([]);
  
  const [selectedCountry, setSelectedCountry] = useState({ code: "in", name: "India" });
  const [selectedCategory, setSelectedCategory] = useState("All Channels");
  const [mediaMode, setMediaMode] = useState("TV");
  const [isLoading, setIsLoading] = useState(false);
  const [isMapReady, setIsMapReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const [hoveredCountry, setHoveredCountry] = useState(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [isSidebarMinimized, setIsSidebarMinimized] = useState(false);
  const [localChannelQuery, setLocalChannelQuery] = useState("");

  const [countryTimeString, setCountryTimeString] = useState("");

  const handleHoverCountry = (countryObj, x, y) => {
    setHoveredCountry(countryObj);
    if (x && y) setMousePos({ x: x + 15, y: y + 15 });
  };

  const visibleChannels = useMemo(() => {
    let output = [...allFetchedChannels];
    
    if (mediaMode === "RADIO") {
      output = output.filter(ch => 
        ch.name.toLowerCase().includes("radio") || 
        ch.group?.toLowerCase().includes("music") ||
        ch.group?.toLowerCase().includes("audio")
      );
    } else if (selectedCategory !== "All Channels") {
      const matchWord = selectedCategory.toLowerCase().replace(" ", "");
      output = output.filter(ch => 
        ch.name.toLowerCase().replace(" ", "").includes(matchWord) || 
        (ch.group && ch.group.toLowerCase().includes(matchWord))
      );
    }
    
    if (localChannelQuery.trim() !== "") {
      const query = localChannelQuery.toLowerCase().trim();
      output = output.filter(ch => ch.name.toLowerCase().includes(query));
    }

    return output.slice(0, 45);
  }, [allFetchedChannels, selectedCategory, localChannelQuery, mediaMode]);

  const updateCountryClock = () => {
    if (!selectedCountry || !selectedCountry.code) {
      setCountryTimeString("");
      return;
    }
    try {
      const codeClean = selectedCountry.code.toLowerCase();
      const targetedTimeZone = countryToTimeZoneMap[codeClean] || undefined;

      const options = {
        timeZone: targetedTimeZone, 
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
      };

      const formatter = new Intl.DateTimeFormat('en-US', options);
      setCountryTimeString(formatter.format(new Date()));
    } catch (e) {
      setCountryTimeString(new Date().toLocaleTimeString());
    }
  };

  useEffect(() => {
    updateCountryClock(); 
    const timer = setInterval(updateCountryClock, 1000);
    return () => clearInterval(timer);
  }, [selectedCountry]);

  const fetchCountryStreams = async (countryCode) => {
    if (!countryCode) return;
    setIsLoading(true);
    try {
      const response = await fetch(`https://iptv-org.github.io/iptv/countries/${countryCode}.m3u`);
      if (!response.ok) throw new Error("Stream connection error");
      
      const m3uText = await response.text();
      const lines = m3uText.split('\n');
      const aggregated = [];
      let currentGroup = "";

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.startsWith('#EXTINF:')) {
          const groupMatch = line.match(/group-title="([^"]+)"/i);
          currentGroup = groupMatch ? groupMatch[1] : "";
          
          const nameParts = line.split(',');
          const name = nameParts[nameParts.length - 1].trim();
          const urlLine = lines[i + 1];
          
          if (urlLine && urlLine.includes('http') && (urlLine.includes('.m3u8') || urlLine.includes('.m3u'))) {
            const cleanUrl = urlLine.trim();
            if (cleanUrl.toLowerCase().includes(".ts")) continue;

            aggregated.push({
              name: name || 'Live Stream',
              url: cleanUrl,
              group: currentGroup
            });
          }
        }
      }
      setAllFetchedChannels(aggregated);
    } catch (err) {
      console.error(err);
      setAllFetchedChannels([]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCountryClick = (zone) => {
    if (!zone.code) return;
    setLocalChannelQuery(""); 
    setSelectedCountry(zone);
  };

  const handleCategorySelect = (category) => {
    setSelectedCategory(category);
    setMenuOpen(false); 
  };

  useEffect(() => {
    fetchCountryStreams(selectedCountry.code);
    setCurrentChannel(null); 
  }, [selectedCountry]);

  useEffect(() => {
    if (currentChannel && videoContainerRef.current) {
      if (playerRef.current) {
        try {
          playerRef.current.dispose();
        } catch (e) {
          console.log("Safe release stream hook invoked");
        }
        playerRef.current = null;
      }

      videoContainerRef.current.innerHTML = "";
      
      const videoEl = document.createElement("video");
      videoEl.id = "global-media-node";
      videoEl.className = "video-js vjs-default-skin vjs-big-play-centered";
      videoEl.setAttribute("playsinline", "true");
      videoEl.setAttribute("crossorigin", "anonymous");
      
      if (mediaMode === "RADIO") {
        videoEl.style.height = "0px";
        videoEl.style.width = "0px";
        videoEl.style.position = "absolute";
        videoEl.style.visibility = "hidden";
      }

      videoContainerRef.current.appendChild(videoEl);

      const newPlayer = videojs(videoEl, {
        controls: true,
        autoplay: true,
        fluid: mediaMode !== "RADIO",
        preload: "auto",
        html5: {
          vhs: { overrideNative: true },
          nativeVideoTracks: false,
          nativeAudioTracks: false
        }
      });

      playerRef.current = newPlayer;

      newPlayer.src({ type: "application/x-mpegURL", src: currentChannel.url });
      
      newPlayer.ready(() => {
        newPlayer.play().catch(() => {
          newPlayer.muted(true);
          newPlayer.play().catch(e => console.error("Auto-recovery sequence active:", e));
        });
      });
    }

    return () => {
      if (playerRef.current) {
        try {
          playerRef.current.dispose();
        } catch (e) {}
        playerRef.current = null;
      }
    };
  }, [currentChannel, mediaMode]);

  return (
    <div style={{ width: "100vw", height: "100vh", position: "relative", background: "#000000", overflow: "hidden" }}>
      
      <Canvas camera={{ position: [0, 0, 4.6], fov: 55 }}>
        <ambientLight intensity={2.5} />
        <Stars radius={100} depth={40} count={1200} factor={6} fade speed={1} />
        <Globe onHoverCountry={handleHoverCountry} onClickCountry={handleCountryClick} onMapLoaded={setIsMapReady} />
        <OrbitControls enableZoom={true} enablePan={false} minDistance={2.2} maxDistance={6.5} />
      </Canvas>

      <button
        onClick={() => setIsSidebarMinimized(!isSidebarMinimized)}
        style={{
          position: "fixed", top: "24px", left: isSidebarMinimized ? "12px" : "302px", 
          background: "rgba(10, 10, 15, 0.9)", border: "1px solid #00ffcc", borderRadius: "4px",
          color: "#00ffcc", fontSize: "12px", fontWeight: "bold", cursor: "pointer", padding: "8px 12px",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 150,
          boxShadow: "0 0 10px rgba(0,255,204,0.3)", backdropFilter: "blur(4px)",
          transition: "left 0.3s cubic-bezier(0.25, 1, 0.5, 1)"
        }}
      >
        {isSidebarMinimized ? "▶ MAXIMIZE PANEL" : "◀ MINIMIZE"}
      </button>

      {mediaMode === "TV" && (
        <button 
          onClick={() => setMenuOpen(!menuOpen)}
          style={{
            position: "fixed", top: "24px", right: "24px", width: "42px", height: "42px", borderRadius: "50%",
            background: "rgba(10, 10, 15, 0.85)", border: menuOpen ? "2px solid #00ffcc" : "1px solid rgba(255,255,255,0.2)",
            color: "#ffffff", fontSize: "22px", fontWeight: "bold", cursor: "pointer", zIndex: 200,
            display: "flex", justifyContent: "center", alignItems: "center", backdropFilter: "blur(8px)",
            boxShadow: menuOpen ? "0 0 15px rgba(0,255,204,0.3)" : "0 4px 12px rgba(0,0,0,0.5)", transition: "all 0.2s"
          }}
        >
          ⋮
        </button>
      )}

      {menuOpen && mediaMode === "TV" && (
        <div style={{
          position: "fixed", top: "76px", right: "24px", width: "240px", maxHeight: "70vh",
          background: "rgba(10, 10, 15, 0.98)", backdropFilter: "blur(16px)", border: "1px solid rgba(255, 255, 255, 0.1)",
          borderRadius: "8px", padding: "12px", overflowY: "auto", zIndex: 190, boxShadow: "0 10px 30px rgba(0,0,0,0.8)",
          display: "flex", flexDirection: "column", gap: "4px"
        }}>
          <div style={{ fontSize: "10px", color: "#555875", padding: "4px 8px", textTransform: "uppercase", fontWeight: "bold", letterSpacing: "0.5px" }}>Select Category</div>
          {channelCategories.map((cat, idx) => (
            <div
              key={idx}
              onClick={() => handleCategorySelect(cat)}
              style={{
                padding: "8px 12px", borderRadius: "4px",
                color: selectedCategory === cat ? "#00ffcc" : "#ffffff",
                background: selectedCategory === cat ? "rgba(0,255,204,0.12)" : "transparent",
                fontSize: "12px", fontFamily: "sans-serif", cursor: "pointer", transition: "all 0.15s"
              }}
            >
              {selectedCategory === cat ? `● ${cat}` : cat}
            </div>
          ))}
        </div>
      )}

      {hoveredCountry && (
        <div style={{
          position: "fixed", left: mousePos.x, top: mousePos.y,
          background: "rgba(255, 255, 255, 0.95)", 
          color: "#000000", padding: "6px 12px", borderRadius: "4px", fontSize: "11px",
          fontWeight: "bold", fontFamily: "sans-serif", textTransform: "uppercase",
          pointerEvents: "none", zIndex: 1000, boxShadow: "0 4px 20px rgba(0,0,0,0.5)"
        }}>
          ▲ ANALYZE: {hoveredCountry.name} {hoveredCountry.code ? `[${hoveredCountry.code.toUpperCase()}]` : ""}
        </div>
      )}

      {currentChannel && (
        <div style={{
          position: "fixed", top: "50%", left: "55%", transform: "translate(-50%, -50%)",
          width: mediaMode === "RADIO" ? "380px" : "520px", maxWidth: "80%", zIndex: 100, background: "#050508",
          padding: "16px", borderRadius: "12px", border: "1px solid #00ffcc",
          boxShadow: "0 0 40px rgba(0,255,204,0.15)"
        }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
            <h3 style={{ color: "#fff", margin: 0, fontSize: "13px", fontFamily: "sans-serif", width: "75%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {mediaMode === "RADIO" ? "📻 Live Radio: " : "📺 "} {currentChannel.name}
            </h3>
            <button 
              onClick={() => setCurrentChannel(null)}
              style={{ background: "#ff3366", color: "#fff", padding: "5px 12px", border: "none", borderRadius: "4px", cursor: "pointer", fontWeight: "bold", fontSize: "11px" }}
            >
              ✕ CLOSE
            </button>
          </div>
          {mediaMode === "RADIO" && (
            <div style={{ background: "rgba(0,255,204,0.05)", borderRadius: "6px", padding: "20px 10px", textAlign: "center", marginBottom: "12px", border: "1px dashed rgba(0,255,204,0.2)" }}>
              <div style={{ fontSize: "24px" }}>🎵</div>
              <div style={{ color: "#00ffcc", fontSize: "11px", marginTop: "8px", fontFamily: "monospace", letterSpacing: "1px" }}>TUNING AUDIO FEED...</div>
            </div>
          )}
          <div ref={videoContainerRef} id="player-mount-wrapper" />
        </div>
      )}

      <div style={{
        position: "fixed", 
        left: isSidebarMinimized ? "-292px" : "0", 
        top: 0, 
        width: "290px", 
        height: "100%",
        background: "rgba(5, 5, 8, 0.95)", 
        backdropFilter: "blur(12px)",
        padding: "24px", 
        overflowY: "auto", 
        zIndex: 50, 
        borderRight: "1px solid rgba(255, 255, 255, 0.08)",
        transition: "left 0.3s cubic-bezier(0.25, 1, 0.5, 1)" 
      }}>
        
        <div style={{ display: "flex", background: "rgba(0,0,0,0.5)", padding: "2px", borderRadius: "6px", border: "1px solid rgba(255,255,255,0.08)", marginBottom: "16px" }}>
          <button 
            onClick={() => { setMediaMode("TV"); setCurrentChannel(null); }}
            style={{
              flex: 1, padding: "6px", border: "none", borderRadius: "4px", cursor: "pointer", fontSize: "11px", fontWeight: "bold",
              background: mediaMode === "TV" ? "#00ffcc" : "transparent", color: mediaMode === "TV" ? "#000" : "#fff", transition: "all 0.2s"
            }}
          >
            📺 TELEVISION
          </button>
          <button 
            onClick={() => { setMediaMode("RADIO"); setCurrentChannel(null); }}
            style={{
              flex: 1, padding: "6px", border: "none", borderRadius: "4px", cursor: "pointer", fontSize: "11px", fontWeight: "bold",
              background: mediaMode === "RADIO" ? "#ff9900" : "transparent", color: mediaMode === "RADIO" ? "#000" : "#fff", transition: "all 0.2s"
            }}
          >
            📻 RADIO DECK
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "6px" }}>
          {selectedCountry.code && (
            <img 
              src={`https://flagcdn.com/w40/${selectedCountry.code.toLowerCase()}.png`} 
              alt="" 
              style={{ borderRadius: "2px", boxShadow: "0 2px 6px rgba(0,0,0,0.4)" }} 
            />
          )}
          <h2 style={{ color: "#ffffff", margin: 0, fontSize: "15px", fontFamily: "sans-serif", letterSpacing: "0.5px" }}>
            {mediaMode === "RADIO" ? "GLOBAL RADIO GRID" : "GLOBAL IPTV GRID"}
          </h2>
        </div>

        <p style={{ color: "#555875", fontSize: "11px", margin: "0 0 4px 0", fontFamily: "sans-serif" }}>
          Target Node: <span style={{ color: mediaMode === "RADIO" ? "#ff9900" : "#00ffcc", fontWeight: "bold" }}>{selectedCountry.name.toUpperCase()}</span>
        </p>
        
        {countryTimeString && (
          <p style={{ color: "#8b8fa3", fontSize: "11px", margin: "0 0 4px 0", fontFamily: "monospace", letterSpacing: "0.5px" }}>
            Local Time: <span style={{ color: "#ff9900", fontWeight: "bold" }}>{countryTimeString}</span>
          </p>
        )}

        {mediaMode === "TV" && (
          <p style={{ color: "#555875", fontSize: "11px", margin: "0 0 14px 0", fontFamily: "sans-serif" }}>
            Active Filter: <span style={{ color: "rgba(255,255,255,0.7)", fontWeight: "bold" }}>{selectedCategory}</span>
          </p>
        )}

        <div style={{ position: "relative", marginTop: "12px", marginBottom: "16px", display: "flex", alignItems: "center" }}>
          <span style={{ position: "absolute", left: "10px", color: "rgba(255, 255, 255, 0.4)", fontSize: "12px" }}>🔍</span>
          <input 
            type="text"
            value={localChannelQuery}
            onChange={(e) => setLocalChannelQuery(e.target.value)}
            placeholder={mediaMode === "RADIO" ? "Search radio networks..." : `Filter active video streams...`}
            style={{
              width: "100%", background: "rgba(0,0,0,0.4)", border: "1px solid rgba(255,255,255,0.1)",
              borderRadius: "4px", padding: "6px 10px 6px 28px", color: "#ffffff", fontSize: "11px",
              fontFamily: "sans-serif", outline: "none"
            }}
          />
        </div>

        <hr style={{ border: "0", height: "1px", background: "rgba(255,255,255,0.05)", marginBottom: "16px" }} />

        {!isMapReady ? (
          <div style={{ color: "#ffffff", fontSize: "11px", fontFamily: "sans-serif", padding: "20px 0", textAlign: "center", opacity: 0.5 }}>
            ⚡ VECTOR MAP ENGINE ENGAGED...
          </div>
        ) : isLoading ? (
          <div style={{ color: "#ffffff", fontSize: "11px", fontFamily: "sans-serif", padding: "20px 0", textAlign: "center", opacity: 0.5 }}>
            ⚡ TUNING INTO LOCAL STREAMS...
          </div>
        ) : visibleChannels.length === 0 ? (
          <p style={{ color: "#555875", fontSize: "11px", fontFamily: "sans-serif" }}>
            {mediaMode === "RADIO" ? "No radio networks found on this node. Click another country!" : "No streams match your parameters."}
          </p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {visibleChannels.map((channel, i) => (
              <div 
                key={i}
                onClick={() => setCurrentChannel(channel)}
                style={{
                  color: "#fff", padding: "10px 12px",
                  background: currentChannel?.name === channel.name ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.02)",
                  borderLeft: currentChannel?.name === channel.name 
                    ? `3px solid ${mediaMode === "RADIO" ? "#ff9900" : "#00ffcc"}` 
                    : "3px solid transparent",
                  borderRadius: "4px", cursor: "pointer", fontSize: "11px", fontFamily: "sans-serif",
                  overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"
                }}
                title={channel.name}
              >
                {mediaMode === "RADIO" ? "📻 " : "📺 "} {channel.name}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
