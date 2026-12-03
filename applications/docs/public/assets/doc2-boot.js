// Shows app.ejs's doc2 boot curtain on a text document's page (`/doc` and `/new`, under `/u/<n>`), as doc2's
// isDocumentPagePath reads it, before the first paint: the static copy of its boot screen that the app replaces with its
// own, whichever engine the load then picks. A sign-in fork's return lands on the fork's own path, so there it goes by
// the page the fork goes back to, as the user app's BootLoader reads it. After a public
// link accepted an invite and redirected here, the marker it left names the document's type, whose static Loading
// Screen app.ejs shows instead, as invitations.ts's peekAcceptedInviteType reads it. Every other path is as before.
;(function () {
  var location = window.location

  /** A fork's return target, as getConsumeForkParameters and getForkStateData read it, or the page's own path */
  function bootPathname() {
    var fork = new URLSearchParams(location.hash.slice(1))
    if (!fork.get('selector') || !/^[A-Za-z0-9_-]+={0,2}$/.test(fork.get('sk') || '')) {
      return location.pathname
    }
    var returnUrl = ''
    try {
      returnUrl = decodeURIComponent(fork.get('returnUrl') || '')
    } catch (error) {
      // Not a return URL
    }
    var url = returnUrl.charAt(0) === '/' ? returnUrl : ''
    if (!url) {
      try {
        var state = JSON.parse(window.sessionStorage.getItem('f' + (fork.get('state') || '').slice(0, 100)) || 'null')
        url = (state && (state.returnUrl || state.url)) || ''
      } catch (error) {
        // No fork state: the fork goes to the app's root
      }
    }
    try {
      return new URL(url, location.origin).pathname
    } catch (error) {
      return location.pathname
    }
  }

  /**
   * The shown boot screen's loading bar, in step with the clock, as the app's LoadingBar does (animationClock.ts):
   * each of its animations gets -(now % cycle) as its delay, its cycle read from the running animation, there and back
   * for `alternate`, so the app's bar, mounted later, goes on where this one is. Before the first paint, which waits
   * for the stylesheet; again on the next frame while the page is still parsing and no bar runs yet.
   */
  function syncBarsToClock() {
    var now = Date.now()
    var synced = false
    var bars = document.querySelectorAll('[id^="doc2-boot-"] [role="progressbar"]')
    for (var i = 0; i < bars.length; i++) {
      if (typeof bars[i].getAnimations !== 'function') {
        return
      }
      var animations = bars[i].getAnimations({ subtree: true })
      var delays = new Map()
      for (var j = 0; j < animations.length; j++) {
        var effect = animations[j].effect
        var target = effect && effect.target
        if (!target || !target.style) {
          continue
        }
        var timing = effect.getTiming()
        var alternate = timing.direction === 'alternate' || timing.direction === 'alternate-reverse'
        var cycle = Number(timing.duration) * (alternate ? 2 : 1)
        delays.set(target, (delays.get(target) || []).concat(cycle > 0 ? -(now % cycle) + 'ms' : '0ms'))
        synced = true
      }
      delays.forEach(function (targetDelays, target) {
        target.style.animationDelay = targetDelays.join(', ')
      })
    }
    if (!synced && document.readyState === 'loading') {
      window.requestAnimationFrame(syncBarsToClock)
    }
  }

  if (/^(\/u\/\d+)?\/(doc|new)\/?$/.test(bootPathname())) {
    document.documentElement.classList.add('doc2-boot')
    window.requestAnimationFrame(syncBarsToClock)
    try {
      var marker = JSON.parse(window.sessionStorage.getItem('doc2-invite-accepted'))
      var params = new URLSearchParams(location.search)
      if (
        marker &&
        typeof marker.type === 'string' &&
        marker.node === params.get('volumeId') + '/' + params.get('linkId')
      ) {
        document.documentElement.setAttribute('data-doc2-boot-type', marker.type)
      }
    } catch (error) {
      // No storage, or a marker it can't read: the boot curtain
    }
  }
})()
