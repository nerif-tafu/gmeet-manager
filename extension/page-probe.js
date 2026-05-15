/** MAIN world: run MeetDetect and publish status to the extension bridge. */
(function () {
  const SOURCE = "meet-companion-probe";
  const CHECK_MS = 3000;

  function publish() {
    if (!document.body || !location.hostname.includes("meet.google.com")) return;

    const status = MeetDetect.detectMeetStatus();
    const inCall =
      MeetDetect.isInMeetCall() || status.recording || status.streaming;

    window.postMessage(
      {
        source: SOURCE,
        ...status,
        inCall,
        url: location.href,
        isTopFrame: window === window.top,
      },
      "*"
    );
  }

  setTimeout(publish, 1500);
  setInterval(publish, CHECK_MS);

  window.addEventListener("pageshow", () => setTimeout(publish, 500));

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;

    if (event.data?.type === "meet-companion-get-status") {
      publish();
      return;
    }

    if (event.data?.type === "meet-companion-join") {
      const result = MeetJoin.runJoin();
      window.postMessage(
        {
          source: SOURCE,
          type: "meet-companion-join-result",
          requestId: event.data.requestId,
          ...result,
        },
        "*"
      );
      setTimeout(publish, 400);
      return;
    }

    if (event.data?.type === "meet-companion-control") {
      Promise.resolve(MeetControl.runControl(event.data.action))
        .then((result) => {
          window.postMessage(
            {
              source: SOURCE,
              type: "meet-companion-control-result",
              requestId: event.data.requestId,
              ...result,
            },
            "*"
          );
          setTimeout(publish, 400);
        })
        .catch(() => {
          window.postMessage(
            {
              source: SOURCE,
              type: "meet-companion-control-result",
              requestId: event.data.requestId,
              ok: false,
              action: event.data.action,
            },
            "*"
          );
        });
    }
  });
})();
