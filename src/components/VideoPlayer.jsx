import { useEffect, useRef } from "react";
import videojs from "video.js";
import "video.js/dist/video-js.css";

export default function VideoPlayer({ streamUrl }) {
  const videoRef = useRef(null);
  const playerRef = useRef(null);

  useEffect(() => {
    if (!videoRef.current) return;

    playerRef.current = videojs(videoRef.current, {
      controls: true,
      autoplay: true,
      muted: true,
      fluid: true,
    });

    return () => {
      playerRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (playerRef.current && streamUrl) {
      playerRef.current.src({
        src: streamUrl,
        type: "video/mp4",
      });

      playerRef.current.play();
    }
  }, [streamUrl]);

  return (
    <video
      ref={videoRef}
      className="video-js vjs-big-play-centered"
      style={{
        position: "absolute",
        bottom: 20,
        right: 20,
        width: 400,
        zIndex: 9999,
        borderRadius: 10,
      }}
    />
  );
}