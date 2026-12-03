"use strict";

(function StartPreview() {
    if (document.documentElement.hasAttribute("data-preview-session") && /^https?:$/.test(location.protocol)) {
        const session = new EventSource("/preview-session");
        window.addEventListener("pagehide", () => session.close(), { once: true });
        window.addEventListener("pageshow", _event => {
            if (_event.persisted) location.reload();
        });
    }
    // Station lamp sequence at file offset $211F2, five updates per entry.
    const stationLamp = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 4, 4, 3, 2, 2, 3, 4, 4, 3, 2, 2, 3, 4, 4, 3, 2, 1, 1, 1, 1, 1, 1, 2, 3, 4, 4, 3, 2, 2, 3, 4, 4, 3, 2];
    const player = document.querySelector("#player");
    const galaxy = new Galaxy();
    const fleet = new Image();
    let systemId = 1;
    let systemTens = null;
    let practiceFlight = false;
    const panel = document.querySelector(".panel");
    const instruments = new Cockpit(panel);
    const mapButton = document.querySelector("#map");
    const mapCanvas = document.querySelector(".map");
    const radar = document.querySelector(".radar");
    const radarContext = radar.getContext("2d");
    const SAVE_KEY = "spacola.flight-galaxy.v1";
    try {
        const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
        if (saved) {
            galaxy.Restore(saved.galaxy);
            if (galaxy.systems[saved.system - 1]) systemId = Number(saved.system);
        }
    } catch (_error) { console.warn("Could not load local flight data.", _error); }

    function _SaveGalaxy() {
        if (practiceFlight) return;
        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify({ system: systemId, galaxy: galaxy.Save(flight) }));
        } catch (_error) { console.warn("Could not store local flight data.", _error); }
    }
    window.addEventListener("pagehide", _SaveGalaxy);
    function _DrawShape(_ctx, _view, _x, _y, _image = fleet) {
        if (!_image.naturalWidth) return;
        _ctx.drawImage(_image, _view.x, _view.y, _view.w, _view.h,
            Math.round(_x) + _view.ox, Math.round(_y) + _view.oy, _view.w, _view.h);
    }

    fleet.src = "dev/generated/fleet.png";
    const screen = document.querySelector(".screen");
    const canvas = document.querySelector(".flight");
    const context = canvas.getContext("2d");
    const controls = { aim: null, x: 0, y: -20, thrust: false, fire: false };
    const touchBar = document.querySelector("#touch-controls");
    const actionTouches = new Map();
    let aimTouch = null;
    let touchMode = window.matchMedia("(pointer: coarse)").matches;
    const stars = new Starfield();
    let tick = 0;
    let endingFrame = 0;
    let speedBand = 0;
    let panelEvent = 0;
    let panelEventStart = 0;
    const panelFrames = [0, 0, 37, 28, 26, 27, 35, 36, 30, 32, 33, 31, 29, 25, 34];
    function _PanelMessage(event) {
        if (event >= panelEvent || tick - panelEventStart >= 105) {
            panelEvent = event;
            panelEventStart = tick;
        }
    }
    const audio = new FlightAudio();
    const effects = new Image();
    effects.src = "dev/generated/effects.png";
    const bursts = [];
    let playerExplosion = null;
    let aimPoint = null;
    let lockAttempt = 0;
    let requestingLock = false;
    let rightHeld = false;
    let pendingThrust = false;
    const mouseStatus = document.querySelector("#mouse-status");
    const radio = document.querySelector("#radio");
    let radioMessage = "";
    function _ShowRadio(_message) {
        radioMessage = _message;
        radio.textContent = GameText(_message);
        radio.hidden = !_message;
    }
    let pendingFire = false;
    let engineVoice = false;
    const start = document.querySelector("#start");
    const pause = document.querySelector("#pause");
    const end = document.querySelector("#end");
    const sound = document.querySelector("#sound");
    let flight = null;
    let paused = false;
    let request = 0;
    const flightClock = new GameClock();
    document.addEventListener("visibilitychange", () => flightClock.Reset());

    function _PlayerInactive() {
        return Boolean(flight?.returnHeight || playerExplosion);
    }

    function _Wrap(_value, _limit) {
        return ((_value % _limit) + _limit) % _limit;
    }

    function _DrawSprite(_image, _frame, _x, _y) {
        if (_image.naturalWidth) {
            context.drawImage(_image, _frame * 32, 0, 32, 32, Math.round(_x) - 16, Math.round(_y) - 16, 32, 32);
        }
    }

    function _RadarContact(dx, dy, kind) {
        const distance = Math.hypot(dx, dy);
        if (kind !== "destination" && distance > SECTOR_SIZE) return;
        const scale = 52 / Math.max(SECTOR_SIZE, distance);
        const x = 56 + Math.round(dx * scale);
        const y = 56 + Math.round(dy * scale);
        const ctx = radarContext;
        ctx.fillStyle = "black";
        if (kind === "ship") {
            ctx.fillRect(x - 2, y - 2, 4, 4);
            ctx.fillStyle = "white";
            ctx.fillRect(x - 1, y - 1, 2, 2);
        } else if (kind === "supply") {
            for (let i=-2;i<=2;i++) {
                ctx.fillStyle = "white";
                ctx.fillRect(x+i,y+2-Math.abs(i),1,1);
                ctx.fillRect(x+i,y-2+Math.abs(i),1,1);
            }
        } else if (kind === "station") {
            ctx.fillRect(x - 3, y - 3, 7, 7);
            ctx.strokeStyle = "white";
            ctx.strokeRect(x - 1.5, y - 1.5, 3, 3);
        } else {
            ctx.beginPath();
            ctx.moveTo(x, y - 4);
            ctx.lineTo(x + 4, y);
            ctx.lineTo(x, y + 4);
            ctx.lineTo(x - 4, y);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = "white";
            ctx.stroke();
        }
    }

    function _Draw() {
        const cameraX = flight.x;
        const cameraY = flight.y;
        const cx = canvas.width / 2;
        const cy = canvas.height / 2;
        context.fillStyle = "black";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = "white";
        stars.Draw(context, cameraX, cameraY, endingFrame);
        radarContext.clearRect(0, 0, radar.width, radar.height);
        radarContext.fillStyle = "white";
        if (endingFrame) {
            _DrawShape(context, EFFECT_SHAPES.lastShip[0], cx, cy, effects);
            return;
        }
        const system = galaxy.current;
        for (const station of system.nearStations) {
            const dx = WorldDelta(station.x - cameraX);
            const dy = WorldDelta(station.y - cameraY);
            _RadarContact(dx, dy, "station");
            _DrawShape(context, EFFECT_SHAPES.station[0], cx + dx, cy + dy, effects);
            const lamp = stationLamp[Math.floor(tick / 5) % stationLamp.length];
            _DrawShape(context, EFFECT_SHAPES.station[lamp], cx + dx, cy + dy, effects);
        }
        for (const box of system.nearSupplies) {
            if (box.hole) {
                const dx = WorldDelta(box.hole.x-cameraX), dy = WorldDelta(box.hole.y-cameraY);
                _RadarContact(dx,dy,"ship");
                _DrawShape(context,EFFECT_SHAPES.blackHole[Math.floor(tick/3)%3],cx+dx,cy+dy,effects);
            }
            if (box.kind === "N") continue;
            const dx = WorldDelta(box.x-cameraX), dy = WorldDelta(box.y-cameraY);
            _RadarContact(dx,dy,"supply");
            const shape = id => _DrawShape(context,EFFECT_SHAPES.supply[id-137],cx+dx,cy+dy,effects);
            shape(140);
            if (box.kind !== "E") shape(SUPPLY_SHAPES[box.kind]);
        }
        for (const rock of system.rocks) {
            const dx=WorldDelta(rock.x-cameraX), dy=WorldDelta(rock.y-cameraY);
            _RadarContact(dx,dy,"ship");
            const frame=rock.small ? 1+Math.floor(rock.age/4)%3 : rock.frame;
            _DrawShape(context,FLEET_SHAPES.STON[frame-1],cx+dx,cy+dy);
        }
        for (const ship of system.visible) {
            if (ship.removed) continue;
            const dx = ship.x - cameraX;
            const dy = ship.y - cameraY;
            if (ship.hasWare) {
                // $19FE0 draws ware 2 before the hull, rotating offset (0,10).
                const sector = ship.driveSector * 2;
                const ware = EFFECT_SHAPES["looseWare" + ((system.id - 1) >> 3)][0];
                _DrawShape(context, ware, cx + dx + ((-10 * SHIP_SINE[sector]) >> 16),
                    cy + dy + ((10 * SHIP_SINE[(sector + 8) & 31]) >> 16), effects);
            }
            for (const layer of ship.spec.layers) {
                const frame = ship.LayerFrame(layer);
                if (!frame) continue;
                const { id } = frame;
                const x = cx + dx + frame.x;
                const y = cy + dy + frame.y;
                if (layer.sprite === "SP_STD") _DrawShape(context, EFFECT_SHAPES.thruster[id - 33], x, y, effects);
                else {
                    const view = FLEET_SHAPES[layer.sprite].find(frame => frame.id === id);
                    if (view) _DrawShape(context, view, x, y);
                }
            }
            _RadarContact(dx, dy, "ship");
        }
        if (!system.delivered) _RadarContact(WorldDelta(system.destination.x - cameraX),
            WorldDelta(system.destination.y - cameraY), "destination");
        const [sx, sy] = galaxy.current.coordinates;
        const sectorCode = ((sx & 15) * 16 + (sy & 15)).toString(16).padStart(2, "0");
        const age = tick - panelEventStart;
        const blink = age < 105 && (age >= 40 || age % 10 < 5);
        instruments.Draw(effects, galaxy, map.cells.indexOf(systemId), sectorCode, blink ? panelFrames[panelEvent] : 0);
        for (const pickup of galaxy.current.pickups) {
            const frame = pickup.ware ? EFFECT_SHAPES["looseWare" + ((system.id - 1) >> 3)][0]
                : EFFECT_SHAPES.pickup[Math.floor((pickup.animationTick ?? 0) / (pickup.frameTicks ?? 8)) % 16];
            _DrawShape(context, frame,
                cx + pickup.x - cameraX, cy + pickup.y - cameraY, effects);
        }
        for (const shot of galaxy.current.enemyShots) {
            if (shot.mine) {
                const tick = Math.floor(shot.age * GAME_HZ);
                const frame = tick < 30 ? FLEET_SHAPES.FJET[3+Math.floor(tick/10)] : FLEET_SHAPES.MINE[Math.floor(tick/2)%2];
                _DrawShape(context,frame,cx+shot.x-cameraX,cy+shot.y-cameraY);
            } else if (shot.type === 60) {
                const frames = [4, 4, 4, 3, 2, 1, 3, 2, 1, 3, 2, 1];
                const id = frames[Math.floor(Math.round(shot.age * GAME_HZ) / 3) % frames.length];
                _DrawShape(context, FLEET_SHAPES.HURR.find(frame => frame.id === id), cx + shot.x - cameraX, cy + shot.y - cameraY);
            } else if (shot.laser) {
                _DrawShape(context, FLEET_SHAPES.LASR.find(frame => frame.id === shot.heading + 1), cx + shot.x - cameraX, cy + shot.y - cameraY);
            } else {
                _DrawShape(context, shot.frame === 179 || shot.frame === 180 ? EFFECT_SHAPES.invaderVariants[shot.frame - 179] : shot.type === 59 ? EFFECT_SHAPES.invaderShot[0] : EFFECT_SHAPES.shot[0],
                    cx + shot.x - cameraX, cy + shot.y - cameraY, effects);
            }
        }
        if (!_PlayerInactive() && controls.thrust) DrawThrusters((x, y, shape, atlas) => _DrawShape(context, shape, x, y, atlas),
            effects, flight.heading, tick, cx, cy);
        for (const shot of flight.shots) {
            if (shot.guided) {
                const heading = (Math.round(Math.atan2(shot.vx,-shot.vy) * 8 / Math.PI)+16)%16;
                _DrawShape(context,FLEET_SHAPES.ROCK[heading],cx+shot.x-cameraX,cy+shot.y-cameraY);
            } else _DrawShape(context, EFFECT_SHAPES.shot[0], cx + shot.x - cameraX, cy + shot.y - cameraY, effects);
        }
        if (!_PlayerInactive() && galaxy.lives > 0) _DrawSprite(player, Math.round(flight.heading) % 32, cx, cy);
        if (flight.returnHeight) {
            const phase = Math.floor(((600 - flight.returnHeight) / 3) % 24 / 8);
            _DrawShape(context, EFFECT_SHAPES.playerReturn[2 - phase], cx, cy, effects);
            _DrawShape(context, EFFECT_SHAPES.playerReturn[3], cx, cy + 4, effects);
            _DrawShape(context, EFFECT_SHAPES.playerReturn[4], cx, flight.returnHeight, effects);
        } else if (flight.shieldTicks && !_PlayerInactive()) {
            _DrawShape(context, EFFECT_SHAPES.playerShield[Math.floor(tick / 3) % 2], cx, cy, effects);
        }
        for (const burst of bursts) {
            _DrawShape(context, burst.frames[Math.floor(burst.age / (burst.frameTicks ?? 2))], cx + burst.x - cameraX, cy + burst.y - cameraY, effects);
        }
        if (aimPoint && !_PlayerInactive() && galaxy.lives > 0) _DrawShape(context, EFFECT_SHAPES.aim[0], aimPoint.x, aimPoint.y, effects);
    }

    function _Tick(_time) {
        const step = 1 / GAME_HZ;
        const steps = flightClock.Advance(_time);
        for (let frame = 0; frame < steps; frame++) {
            tick++;
            stars.Step();
            if (endingFrame) {
                if (++endingFrame >= 128) {
                    _SetFlight(false);
                    _ShowTitle(true);
                    if (!practiceFlight) highscores.Offer(galaxy.score);
                    return;
                }

                continue;
            }
            if (flight.shieldTicks > 0) {
                flight.shieldTicks--;
                if (flight.shieldTicks === 70) _PanelMessage(12);
                if (!flight.shieldTicks) audio.Play("SHIELDAW");
            }
            if (_PlayerInactive()) flight.AdvanceShots(step);
            const oldX = flight.x;
            const oldY = flight.y;
            // Keep a short press that starts and ends between two simulation steps.
            const thrust = !_PlayerInactive() && (controls.thrust || pendingThrust);
            pendingThrust = false;
            if (!_PlayerInactive() && flight.Step({ ...controls, thrust, fire: pendingFire, held: controls.fire, gear:galaxy.gear, targets:galaxy.current.visible }, step)) audio.Play("SHOT");
            // $1627A compares the squared integer displacement per game update.
            const speedSquared = Math.floor(flight.vx * step) ** 2 + Math.floor(flight.vy * step) ** 2;
            const band = speedSquared >= 40000 ? 2 : Number(speedSquared >= 2500);
            if (band !== speedBand) {
                speedBand = band;
                if (band) _PanelMessage(band + 5);
            }
            if (thrust && !engineVoice) {
                audio.Engine(true);
                engineVoice = true;
            } else if (!thrust && engineVoice) {
                audio.Engine(false);
                engineVoice = false;
            }
            pendingFire = false;
            for (let i = bursts.length - 1; i >= 0; i--) {
                bursts[i].age++;
                bursts[i].x += bursts[i].vx * step;
                bursts[i].y += bursts[i].vy * step;
                if (bursts[i].age >= bursts[i].frames.length * (bursts[i].frameTicks ?? 2)) bursts.splice(i, 1);
            }
            galaxy.current.Step(flight, step, (_ship, vx, vy, awardPoints) => {
                if (awardPoints) galaxy.AddScore(_ship.spec.killPoints);
                const variant = _ship.spec.deathBurst || (Math.random() < 0.5 ? 3 : 4);
                bursts.push({ x: _ship.x, y: _ship.y, vx, vy, age: 0, frames: EFFECT_SHAPES["burst" + variant] });
                if (_ship.spec.sound) audio.Play(_ship.spec.sound);
            }, (ship, shot) => {
                audio.Play(ship.spec.hitSound);
                if (ship.spec.hitBurst) bursts.push({ x: shot.x, y: shot.y, vx: shot.vx, vy: shot.vy,
                    age: 0, frames: EFFECT_SHAPES["burst" + ship.spec.hitBurst] });
            }, name => audio.Play(name));
            const system = galaxy.current;
            // $E720 dispatches supply, loose ware, station and alien in that order.
            const contactPhase = system.frame & 3;
            const dock = contactPhase === 2 && !_PlayerInactive() ? galaxy.Dock(flight) : null;
            if (dock === "WINS") {
                flight.vx = flight.vy = 0;
                audio.Play("WINS");
                _ShowRadio("Delivery complete.");
                _Draw();
                _SetPaused(true);
                ShowAccounts(false);
                return;
            }
            if (dock === "FALSEPUT") {
                audio.Play(dock);
                _ShowRadio("Wrong station.");
                _PanelMessage(9);
                _SaveGalaxy();
            }
            system.pickups = system.pickups.filter(pickup => {
                pickup.animationTick = ((pickup.animationTick ?? 0) + 1) % ((pickup.frameTicks ?? 8) * 16);
                const contact = system.AdvancePickup(pickup, flight, step);
                if (pickup.delay > 0) { pickup.delay = Math.max(0, pickup.delay - step); return true; }
                if (_PlayerInactive() || !contact || contactPhase !== (pickup.ware ? 1 : 3)) return true;
                if (pickup.ware) {
                    if (system.cargo < 7) system.cargo++;
                    audio.Play("GETWARE");
                } else {
                    if (system.aliens >= 40) return true;
                    system.aliens++;
                    audio.Play("GETALIEN");
                    galaxy.AddScore(pickup.points);
                    if (system.aliens === 40) _PanelMessage(13);
                }
                return false;
            });
            let hit = false;
            const contact = (object,radius) => Crossed(WorldDelta((object.oldX ?? object.x)-oldX),
                WorldDelta((object.oldY ?? object.y)-oldY),WorldDelta(object.x-flight.x),WorldDelta(object.y-flight.y),radius);
            for (const box of system.nearSupplies) {
                // $23E6A sets the supply object's half-extents to 10 on both axes.
                if (contactPhase !== 0 || _PlayerInactive() || !ObjectsOverlap(box, flight, 15)) continue;
                const previousCargo = system.cargo;
                const used = system.UseSupply(box,galaxy,flight);
                if (!used) continue;
                // Original contact handlers at $1633C-$16598 (including the TOS header).
                if (used === "D") {
                    if (system.cargo > previousCargo) audio.Play("GETWARE");
                } else if (box.kind === "E") {
                    audio.Play(used === "C" ? "CREDIT" : used === "F" ? "FALSCALL" : "PANEL");
                }
                _SaveGalaxy();
            }
            for (const r of [...system.rocks]) {
                const shot = flight.shots.findIndex(p => Crossed(WorldDelta((p.oldX??p.x)-r.oldX),WorldDelta((p.oldY??p.y)-r.oldY),
                    WorldDelta(p.x-r.x),WorldDelta(p.y-r.y),r.radius+1));
                if (shot >= 0) flight.shots.splice(shot,1);
                const ram = !_PlayerInactive() && contact(r,r.radius+5);
                const alien = system.visible.find(ship => !ship.removed && ship.spec.destroyedOnContact?.includes(r.small?3:2)
                    && Math.hypot(ship.x-r.x,ship.y-r.y) < r.radius+6);
                if (alien) system.RemoveShip(alien);
                if (!ram) r.touching = false;
                if (shot < 0 && !ram && !alien) continue;
                if (ram && flight.shieldTicks && shot < 0 && !alien) {
                    if (!r.touching) FleetShip.prototype.Deflect.call(Object.assign(r,{spec:{mass:r.small?300:2000}}),flight,1000);
                    r.touching = true;
                    continue;
                }
                if (ram && !flight.shieldTicks) hit = true;
                system.BreakRock(r);
                bursts.push({x:r.x,y:r.y,vx:r.vx,vy:r.vy,age:0,frames:EFFECT_SHAPES.burst3});
                audio.Play("ROCKEXPL");
            }
            for (const ship of system.visible) {
                // $E628/$E63A: player against the fleet on even phases of the normal loop.
                if ((system.frame & 1) || ship.removed || _PlayerInactive() || !ship.OverlapsPlayer(flight)) continue;
                if (ship.ContactWithPlayer(flight,system)) {
                    bursts.push({x:ship.x,y:ship.y,vx:ship.vx,vy:ship.vy,age:0,frames:EFFECT_SHAPES["burst"+(ship.spec.deathBurst||3)]});
                    if (ship.spec.sound) audio.Play(ship.spec.sound);
                }
                if (ship.hasWare && ship.spec.wareDestination === "player") {
                    ship.hasWare = false;
                    ship.nextDecision = 0;
                    system.cargo++;
                    audio.Play("LAUGHT");
                }
                if (ship.spec.playerContact === "removeShield") {
                    if (flight.shieldTicks) audio.Play("SHIELDAW");
                    flight.shieldTicks = 0;
                } else if (!flight.shieldTicks) {
                    if (ship.StealWare(system)) audio.Play("OHOH");
                    if (!ship.spec.playerContact) hit = true;
                }
            }
            system.enemyShots = system.enemyShots.filter(shot => {
                if (!system.AdvanceEnemyShot(shot, flight, oldX, oldY, step) || _PlayerInactive()) return shot.life > 0;
                if (shot.type === 60) {
                    bursts.push({ x: shot.x, y: shot.y, vx: shot.vx, vy: shot.vy, age: 0, frameTicks: 3, frames: EFFECT_SHAPES.hurricaneImpact });
                    if (!_PlayerInactive() && !flight.shieldTicks && system.EjectCargo(flight, shot)) audio.Play("LAUGHT");
                    return false;
                }
                hit = true;
                return false;
            });
            if (flight.AdvanceReturn() || (playerExplosion && !galaxy.lives && !bursts.includes(playerExplosion))) {
                playerExplosion = null;
                if (galaxy.lives === 0) {
                    endingFrame = 1;
                    audio.Play("FINITO");
                    mapButton.hidden = pause.hidden = end.hidden = true;
                    document.querySelector("#instructions").hidden = true;
                    if (document.pointerLockElement === canvas) gameMouse.Exit();
                } else {
                    system.aliens = 0;
                    if (!system.delivered) system.cargo = 1;
                    // $15E40..$15E70 selects event 5 once in four, otherwise event 3.
                    _PanelMessage(Math.random() < 0.25 ? 5 : 3);
                    _SaveGalaxy();
                }
            } else if (hit && !flight.shieldTicks && !_PlayerInactive()) {
                galaxy.lives--;
                galaxy.gear = {missiles:0};
                if (galaxy.lives) flight.BeginReturn();
                const variant = [1, 5, 6, 7][galaxy.current.RandomWord() & 3];
                playerExplosion = { x: flight.x, y: flight.y, vx: flight.vx, vy: flight.vy, age: 0, frames: EFFECT_SHAPES["burst" + variant] };
                bursts.push(playerExplosion);
                const resumeThrust = rightHeld && document.pointerLockElement === canvas;
                _ReleaseMouse();
                rightHeld = controls.thrust = resumeThrust;
                audio.Play("EXPL2");
                if (galaxy.lives) audio.Play("SURF");
                flight.vx = flight.vy = 0;
                _SaveGalaxy();
            }

        }
        if (steps) _Draw();
        request = requestAnimationFrame(_Tick);
    }

    function _CaptureMouse() {
        if (touchMode || !flight || paused || endingFrame || !mapCanvas.hidden || requestingLock || document.pointerLockElement === canvas) return;
        if (gameMouse.released) {
            mouseStatus.hidden = false;
            return;
        }
        const attempt = ++lockAttempt;
        requestingLock = true;
        function failed() {
            if (attempt !== lockAttempt) return;
            requestingLock = false;
            mouseStatus.hidden = false;
        }
        try {
            if (!canvas.requestPointerLock) return failed();
            gameMouse.Request(canvas).catch(failed);
        } catch { failed(); }
    }

    function _SetPaused(_paused) {
        systemTens = null;
        paused = _paused;
        _ShowTouchControls();
        ++lockAttempt;
        requestingLock = false;
        mouseStatus.hidden = true;
        pause.disabled = !galaxy.lives && !_PlayerInactive();
        _ReleaseMouse();
        cancelAnimationFrame(request);
        flightClock.Reset();
        pause.textContent = GameText(paused ? "Resume (F4)" : "Pause (F4)");
        if (paused) {
            _SaveGalaxy();
            if (document.pointerLockElement === canvas) gameMouse.Exit();
        } else {
            request = requestAnimationFrame(_Tick);
            _CaptureMouse();
        }
    }

    function _SetFlight(_active) {
        _ShowRadio("");
        if (flight && galaxy.current) {
            _SaveGalaxy();
            galaxy.current.position = [flight.x, flight.y];
            galaxy.current = null;
        }
        mapCanvas.hidden = true;
        _ShowTitle(false);
        bursts.length = 0;
        playerExplosion = null;
        endingFrame = speedBand = panelEvent = 0;
        flight = _active ? new Flight() : null;
        titleButton.hidden = _active;
        if (_active) audio.Unlock();
        if (_active) galaxy.Enter(systemId, flight);
        radar.hidden = panel.hidden = mapButton.hidden = !_active;
        start.hidden = _active;
        document.querySelector(".ship").hidden = _active;
        for (const element of [canvas, pause, end, document.querySelector("#instructions")]) {
            element.hidden = !_active;
        }
        _SetPaused(!_active);
        if (_active) {
            aimPoint = { x: 252, y: 172 };
            controls.x = 0;
            controls.y = -20;
            controls.aim = 0;
            _Draw();
        }
        else {
            audio.Stop();
        }
    }

    function _ToggleSound() {
        audio.enabled = !audio.enabled;
        if (audio.enabled && title.hidden) audio.Unlock();
        else if (audio.enabled) _StartTitleMusic();
        else {
            audio.Stop();
            titleMusic.pause();
            if (!title.hidden) _RunTitle();
            engineVoice = false;
        }
        sound.setAttribute("aria-pressed", String(audio.enabled));
    }

    function _ReleaseMouse() {
        rightHeld = false;
        pendingThrust = false;
        aimTouch = null;
        actionTouches.clear();
        for (const button of touchBar.children) button.classList.remove("active");
        pendingFire = false;
        audio.Engine(false);
        engineVoice = false;
        controls.fire = false;
        controls.thrust = false;
    }

    function _MoveAim(dx, dy) {
        aimPoint.x = Math.max(0, Math.min(canvas.width - 1, aimPoint.x + dx));
        aimPoint.y = Math.max(0, Math.min(canvas.height - 1, aimPoint.y + dy));
        const x = Math.round(aimPoint.x) - canvas.width / 2;
        const y = Math.round(aimPoint.y) - canvas.height / 2;
        controls.x = x;
        controls.y = y;
        controls.aim = MouseHeading(x, y);
    }

    function _ReadMouse(_event) {
        if (touchMode || _event.pointerType === "touch") return;
        // Releases must also reach us during transitions and when both buttons were held.
        if (_event.type === "mouseup" || _event.type === "pointerup") {
            if (_event.button === 0 || !(_event.buttons & 1)) controls.fire = false;
            if (_event.button === 2 || !(_event.buttons & 2)) {
                rightHeld = false;
                controls.thrust = false;
            }
            return;
        }
        if (!flight || paused || endingFrame || !mapCanvas.hidden) return;
        if (_event.type === "mousedown" && _event.button === 2 &&
            (document.pointerLockElement === canvas || screen.contains(_event.target))) {
            _event.preventDefault();
            gameMouse.released = false;
            rightHeld = true;
            if (document.pointerLockElement !== canvas) {
                _CaptureMouse();
                return;
            }
            pendingThrust = !_PlayerInactive();
            controls.thrust = true;
            return;
        }
        if (_PlayerInactive() || document.pointerLockElement !== canvas) return;
        if (_event.type === "mousemove") {
            _MoveAim(_event.movementX, _event.movementY);
        } else if (_event.button === 0) {
            if (!controls.fire) pendingFire = true;
            controls.fire = true;
        }
    }

    function _ShowTouchControls() {
        document.documentElement.classList.toggle("touch-flight", touchMode);
        touchBar.hidden = !touchMode || !flight || paused;
        if (touchMode) mouseStatus.hidden = true;
    }

    document.addEventListener("pointerdown", event => {
        const touch = event.pointerType === "touch";
        if (touch === touchMode) return;
        _ReleaseMouse();
        touchMode = touch;
        if (touch && document.pointerLockElement) gameMouse.Exit();
        _ShowTouchControls();
    }, true);

    function _TouchActive(event) {
        return event.pointerType === "touch" && flight && !paused && !_PlayerInactive() && !endingFrame;
    }
    canvas.addEventListener("pointerdown", event => {
        if (!_TouchActive(event) || aimTouch) return;
        event.preventDefault();
        canvas.setPointerCapture(event.pointerId);
        aimTouch = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });
    canvas.addEventListener("pointermove", event => {
        if (aimTouch?.id !== event.pointerId) return;
        const box = canvas.getBoundingClientRect();
        _MoveAim((event.clientX - aimTouch.x) * canvas.width / box.width,
            (event.clientY - aimTouch.y) * canvas.height / box.height);
        aimTouch.x = event.clientX;
        aimTouch.y = event.clientY;
    });

    function _SetTouchAction(id, button) {
        const previous = actionTouches.get(id)?.dataset.action;
        if (button) actionTouches.set(id, button);
        else actionTouches.delete(id);
        const buttons = new Set(actionTouches.values());
        for (const item of touchBar.children) item.classList.toggle("active", buttons.has(item));
        const actions = new Set(Array.from(buttons, item => item.dataset.action));
        controls.fire = actions.has("fire") || actions.has("both");
        controls.thrust = actions.has("thrust") || actions.has("both");
        const action = button?.dataset.action;
        if ((action === "fire" || action === "both") && previous !== "fire" && previous !== "both") pendingFire = true;
    }
    touchBar.addEventListener("pointerdown", event => {
        if (!_TouchActive(event) || !event.target.dataset.action) return;
        event.preventDefault();
        event.target.setPointerCapture(event.pointerId);
        _SetTouchAction(event.pointerId, event.target);
    });
    touchBar.addEventListener("pointermove", event => {
        if (!actionTouches.has(event.pointerId)) return;
        const button = document.elementFromPoint(event.clientX, event.clientY);
        if (button?.parentElement === touchBar && button !== actionTouches.get(event.pointerId))
            _SetTouchAction(event.pointerId, button);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
        document.addEventListener(type, event => {
            if (aimTouch?.id === event.pointerId) aimTouch = null;
            if (actionTouches.has(event.pointerId)) _SetTouchAction(event.pointerId, null);
        });
    }
    function FreeGameMouse() {
        gameMouse.released = true;
        ++lockAttempt;
        requestingLock = false;
        _ReleaseMouse();
        gameMouse.Exit();
        mouseStatus.hidden = touchMode || !flight || paused || Boolean(endingFrame);
    }
    document.addEventListener("visibilitychange", () => { if (document.hidden) FreeGameMouse(); });
    window.addEventListener("pagehide", FreeGameMouse);

    for (const type of ["mousemove", "mousedown", "mouseup", "pointerup"]) {
        window.addEventListener(type, _ReadMouse, true);
    }
    document.addEventListener("pointerlockchange", () => {
        ++lockAttempt;
        requestingLock = false;
        const locked = document.pointerLockElement;
        if (locked && (gameMouse.released || locked !== gameMouse.target || locked.hidden)) {
            document.exitPointerLock();
            return;
        }
        // Browsers can consume Escape without delivering a keydown to the page.
        if (!locked && gameMouse.locked) {
            gameMouse.released = true;
            gameMouse.target = null;
        }
        gameMouse.locked = Boolean(locked);
        const captured = locked === canvas;
        if (captured && (!flight || paused || endingFrame || !mapCanvas.hidden)) gameMouse.Exit();
        if (captured && !touchMode) controls.thrust = rightHeld;
        if (!captured && !touchMode) _ReleaseMouse();
        mouseStatus.hidden = touchMode || captured || !flight || paused || Boolean(endingFrame);
    });
    document.addEventListener("pointerlockerror", () => {
        requestingLock = false;
        mouseStatus.hidden = touchMode || !flight || paused || Boolean(endingFrame) || document.pointerLockElement === canvas;
    });
    // With another button held, Pointer Events report a button transition as pointermove.
    function ReadThrustEdge(event) {
        if (event.pointerType !== "mouse" || event.button !== 2 || document.pointerLockElement !== canvas) return;
        const down = Boolean(event.buttons & 2);
        if (down && !rightHeld && flight && !paused && !_PlayerInactive() && !endingFrame) pendingThrust = true;
        rightHeld = controls.thrust = down;
    }
    window.addEventListener("pointerdown", ReadThrustEdge, true);
    window.addEventListener("pointermove", ReadThrustEdge, true);
    window.addEventListener("pointercancel", event => {
        if (event.pointerType === "mouse" && !touchMode) _ReleaseMouse();
    }, true);
    screen.addEventListener("contextmenu", event => event.preventDefault());
    const map = new GalaxyMap(mapCanvas, galaxy, effects, id => {
        _ShowRadio("");
        systemId = id;
        mapCanvas.hidden = true;
        bursts.length = 0;
        if (!flight) _SetFlight(true);
        else {
            galaxy.Enter(id, flight);
            _Draw();
            _SetPaused(false);
        }
        _SaveGalaxy();
    }, (ctx, text) => sequence.DrawText(ctx, text, 252, 60));
    function _OpenMap() {
        if (_PlayerInactive() || endingFrame) return;
        if (galaxy.completed) {
            ShowAccounts(true);
            return;
        }
        if (galaxy.lives <= 0) {
            if (flight) _SetFlight(false);
            Object.assign(galaxy, new Galaxy());
            map.cells = galaxy.MapCells();
            systemId = 1;
        }
        _ShowTitle(false);
        if (flight) _SetPaused(true);
        start.hidden = titleButton.hidden = true;
        document.querySelector(".ship").hidden = true;
        map.Open(systemId, !touchMode);
    }
    mapButton.addEventListener("click", _OpenMap);
    const title = document.querySelector("#title-screen");
    const highscores = new Highscores();
    const sequence = new TitleSequence(title, effects, () => audio.Play("SWON"), highscores);
    const cadence = document.querySelector("#cadence");
    const nativeSize = document.querySelector("#native-size");
    const sizeKey = "spacola.1991.nativeSize";
    function setNativeSize(enabled) {
        screen.classList.toggle("native-size", enabled);
        nativeSize.setAttribute("aria-pressed", String(enabled));
    }
    function syncPixelSize() {
        const ratio = window.devicePixelRatio || 1;
        screen.style.setProperty("--native-width", 640 / ratio + "px");
        matchMedia(`(resolution: ${ratio}dppx)`).addEventListener("change", syncPixelSize, { once: true });
    }
    syncPixelSize();
    try { setNativeSize(localStorage.getItem(sizeKey) === "true"); } catch { /* Storage is optional. */ }
    nativeSize.addEventListener("click", () => {
        const enabled = !screen.classList.contains("native-size");
        setNativeSize(enabled);
        try { localStorage.setItem(sizeKey, String(enabled)); } catch { /* Session only. */ }
    });
    function setSmooth30(enabled) {
        flightClock.SetSmooth30(enabled);
        sequence.clock.SetSmooth30(enabled);
        cadence.setAttribute("aria-pressed", String(enabled));
    }
    const cadenceKey = "spacola.1991.smooth30";
    try { setSmooth30(localStorage.getItem(cadenceKey) === "true"); } catch { /* Storage is optional. */ }
    cadence.addEventListener("click", () => {
        setSmooth30(!flightClock.smooth30);
        try { localStorage.setItem(cadenceKey, String(flightClock.smooth30)); } catch { /* Session only. */ }
    });
    const titleMusic = document.querySelector("#title-track");
    let titleRunning = false;
    let musicAttempt = 0;
    function _RunTitle() {
        if (titleRunning || title.hidden) return;
        titleRunning = true;
        sequence.Start();
    }
    async function _StartTitleMusic() {
        if (!titleMusic.hasAttribute("src")) return _RunTitle();
        const attempt = ++musicAttempt;
        try {
            await titleMusic.play();
            if (musicAttempt === attempt) _RunTitle();
        } catch (error) {
            if (musicAttempt !== attempt || title.hidden || !audio.enabled) return;
            if (error.name !== "NotAllowedError") console.warn("Title music:", error);
        }
    }
    function _ResumeTitleAudio() {
        if (title.hidden || !audio.enabled) return;
        audio.Unlock();
        if (titleMusic.paused && !titleMusic.error) _StartTitleMusic();
    }
    document.addEventListener("click", event => {
        if (!event.target.closest("#sound, #title-button")) _ResumeTitleAudio();
    });
    document.querySelector("#language").addEventListener("change", _ResumeTitleAudio);
    document.addEventListener("keydown", event => {
        if (!event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey &&
            !guide.open && !["F1", "F5", "F9", "Escape"].includes(event.code) && !event.target.closest?.("button, a")) {
            _ResumeTitleAudio();
        }
    });
    title.addEventListener("click", event => {
        event.stopPropagation();
        if (titleMusic.hasAttribute("src") && audio.enabled && titleMusic.paused && !titleMusic.error) {
            _ResumeTitleAudio();
            return;
        }
        _OpenMap();
    });
    const titleButton = document.querySelector("#title-button");
    function _ShowTitle(_visible) {
        title.hidden = !_visible;
        if (_visible) highscores.Refresh();
        else highscores.form.hidden = true;
        if (!flight) document.querySelector(".ship").hidden = _visible;
        ++musicAttempt;
        titleRunning = false;
        sequence.Stop();
        if (_visible) {
            sequence.image.hidden = false;
            sequence.canvas.hidden = true;
            _RunTitle();
            if (audio.enabled) _StartTitleMusic();
        } else {
            titleMusic.pause();
            titleMusic.currentTime = 0;
        }
        document.querySelector("#show-cockpit").hidden = !_visible;
        titleButton.hidden = _visible || Boolean(flight);
    }
    titleButton.addEventListener("click", () => _ShowTitle(true));
    pause.textContent = GameText("Pause (F4)");
    gameLanguage.addEventListener("change", () => {
        _ShowRadio(radioMessage);
        pause.textContent = GameText(paused ? "Resume (F4)" : "Pause (F4)");
        if (!mapCanvas.hidden) map.Draw();
        if (titleRunning && !sequence.canvas.hidden) sequence.Draw(sequence.page);
        if (flight) _Draw();
    });
    _ShowTitle(true);
    document.querySelector("#show-cockpit").addEventListener("click", _event => {
        _event.stopPropagation();
        _ShowTitle(false);
    });
    start.addEventListener("click", _OpenMap);
    screen.addEventListener("click", () => {
        gameMouse.released = false;
        if (!flight) _OpenMap();
        else _CaptureMouse();
    });
    pause.addEventListener("click", () => { if (!pause.disabled && mapCanvas.hidden) _SetPaused(!paused); });
    end.addEventListener("click", () => _SetFlight(false));
    sound.addEventListener("click", _ToggleSound);
    window.addEventListener("blur", () => { systemTens = null; FreeGameMouse(); });

    const accounts = document.querySelector("#accounts");
    const certificate = document.querySelector("#certificate");
    function ShowAccounts(retirement) {
        if (document.pointerLockElement) gameMouse.Exit();
        document.querySelector("#accounts-heading").textContent = GameText(retirement ? "Pension notice" : "Account statement");
        document.querySelector("#settlement").hidden = retirement;
        document.querySelector("#account-next").hidden = retirement;
        document.querySelector("#pension-finish").hidden = !retirement;
        document.querySelector("#pension-print").hidden = !retirement;
        certificate.hidden = !retirement;
        if (retirement) {
            document.querySelector("#capital").textContent = galaxy.score;
            document.querySelector("#monthly").textContent = galaxy.monthlyPension;
        } else {
            for (const [key, value] of Object.entries(galaxy.statement))
                document.getElementById(key).textContent = key === "contribution" ? "-" + value : value;
        }
        if (!accounts.open) accounts.showModal();
    }
    function CloseAccounts() {
        const retiring = !certificate.hidden;
        accounts.close();
        certificate.hidden = true;
        if (!retiring) return _OpenMap();
        const finalScore = galaxy.score;
        _SetFlight(false);
        Object.assign(galaxy, new Galaxy());
        map.cells = galaxy.MapCells();
        systemId = 1;
        _SaveGalaxy();
        _ShowTitle(true);
        if (!practiceFlight) highscores.Offer(finalScore);
    }
    accounts.addEventListener("cancel", event => { event.preventDefault(); CloseAccounts(); });
    document.querySelector("#account-next").addEventListener("click", CloseAccounts);
    document.querySelector("#pension-finish").addEventListener("click", CloseAccounts);
    document.querySelector("#pension-print").addEventListener("click", () => window.print());
    const guide = document.querySelector("#quick-guide");
    let resumeAfterGuide = false;
    function OpenGuide() {
        resumeAfterGuide = Boolean(flight && !paused && mapCanvas.hidden);
        if (resumeAfterGuide) _SetPaused(true);
        guide.showModal();
    }
    guide.addEventListener("close", () => {
        if (resumeAfterGuide && flight && paused && mapCanvas.hidden) _SetPaused(false);
        resumeAfterGuide = false;
    });
    document.querySelector("#guide-button").addEventListener("click", OpenGuide);
    document.addEventListener("keydown", _event => {
        if (/^F(?:[1-9]|1[0-2])$/.test(_event.code)) _event.preventDefault();
        if (_event.code === "Escape" && (document.pointerLockElement || requestingLock || gameMouse.target)) {
            if (_event.ctrlKey) _event.preventDefault();
            FreeGameMouse();
            return;
        }
        if (accounts.open) {
            if (!certificate.hidden && !_event.repeat) {
                if (_event.code === "F5") CloseAccounts();
                else if (/^F[1-4]$/.test(_event.code)) window.print();
            }
            return;
        }
        if (guide.open) {
            if (_event.code === "F9") {
                _event.preventDefault();
                if (!_event.repeat) guide.close();
            }
            return;
        }
        if (_event.target.closest?.("#highscore-form")) return;
        if (_event.target.id === "language" && !/^F[1-59]$/.test(_event.code)) return;
        if (_event.altKey || _event.metaKey) return;
        const code = _event.code;
        if (flight && !paused && !endingFrame && !_PlayerInactive() && !_event.ctrlKey &&
            !_event.target.closest?.("input, textarea, select, [contenteditable=true]") && /^[0-9]$/.test(_event.key)) {
            _event.preventDefault();
            if (_event.repeat) return;
            const digit = Number(_event.key);
            if (systemTens === null) systemTens = digit * 10;
            else {
                const target = systemTens + digit;
                systemTens = null;
                if (target >= 1 && target <= galaxy.systems.length) {
                    if (!practiceFlight) _SaveGalaxy();
                    practiceFlight = true;
                    systemId = target;
                    _SetFlight(true);
                }
            }
            return;
        }
        if (endingFrame && code !== "F5") return;
        if (code === "F8" && !mapCanvas.hidden && !_event.ctrlKey) {
            if (!_event.repeat) {
                const id = galaxy.CompleteNextSystem(map.cells[map.focus]);
                if (id !== null) {
                    if (galaxy.completed) {
                        _SaveGalaxy();
                        ShowAccounts(true);
                        return;
                    }
                    map.focus = map.cells.indexOf(id);
                    map.Draw();
                    _SaveGalaxy();
                }
            }
        } else if (code === "F9" && !_event.ctrlKey) {
            if (!_event.repeat) OpenGuide();
        } else if (code === "F1" && !flight) {
            _OpenMap();
        } else if (code === "KeyM" && flight) {
            _OpenMap();
        } else if (code === "Escape" && !_event.ctrlKey && !mapCanvas.hidden) {
            if (document.pointerLockElement === mapCanvas) gameMouse.Exit();
            mapCanvas.hidden = true;
            if (!flight) {
                start.hidden = false;
                _ShowTitle(true);
            }
        } else if (code === "F5") {
            if (!_event.repeat) _ToggleSound();
        } else if (flight && ["Space", "F4"].includes(code)) {
            if (!_event.repeat && !pause.disabled && mapCanvas.hidden) _SetPaused(!paused);

        } else if (flight && code === "F3") {
            _SetFlight(false);
        } else return;
        _event.preventDefault();
    });
})();
