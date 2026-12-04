# Frame Anime

Hold up both hands and make a frame with your thumbs and index fingers. Inside the frame, the camera is drawn as anime, live; outside it stays ordinary video.

- Hand tracking: MediaPipe Hand Landmarker, in the browser.
- AI anime: Decart `lucy-restyle-2` real-time video, switched on when `DECART_API_KEY` and a Redis store are set (see `DEPLOY.md`). The key stays in `api/token.js`; the browser only gets a 10-second client token after cost caps pass.
- Without a key: an on-device cartoon filter (WebGL), labelled as such on the page.

```bash
npm install && npm run dev   # http://localhost:5173
npm test
```
