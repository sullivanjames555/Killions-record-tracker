# Tour video

Films the real screens in Chrome with demo records and joins the scenes into an MP4.

1. `node film.js` (needs Playwright and Chrome; frames go to /home/claude/video/frames)
2. `ls -d frames/*/ | xargs -P 2 -n 1 ./encode.sh`
3. Join `scenes/*.mp4` with ffmpeg's concat demuxer and `-c copy`.
