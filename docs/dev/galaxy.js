"use strict";

// The fixed Jet hulls switch cardinal nozzles according to the thrust vector.
const JET_NOZZLES = [
    [1, 1, 1, 5, 5, 5, 5, 9, 9, 9, 9, 13, 13, 13, 13, 1],
    [0, 0, 5, 0, 0, 0, 9, 0, 0, 0, 13, 0, 0, 0, 1, 0]
];

// $623C, sampled at the player's 32 headings (fleet uses every second entry).
const SHIP_SINE = [0, 12785, 25079, 36409, 46340, 54491, 60547, 64276, 65536, 64276, 60547, 54491, 46340, 36409, 25079, 12785, 0, -12785, -25079, -36409, -46340, -54491, -60547, -64276, -65536, -64276, -60547, -54491, -46340, -36409, -25079, -12785];

function ShipSector(dx, dy) {
    const x = Math.abs(dx), y = Math.abs(dy);
    let sector = 0;
    for (const ratio of [13 / 64, 21 / 32, 1.5, 5]) {
        if (x > y * ratio) sector++;
    }
    return (dy < 0 ? (dx < 0 ? 16 - sector : sector) : (dx < 0 ? 8 + sector : 8 - sector)) & 15;
}

// $1795E/$17A30: two incremental turns per call, with a reversible axis on type 32.
function TurnShip(angle, target, spec) {
    const centre = target * 16 + 8;
    const distance = Math.abs(centre - angle);
    if (spec.type === 32 && distance >= 70 && distance < 198) angle = (angle + 128) & 255;
    for (let i = 0; i < 2 && (angle >> 4) !== target; i++) {
        const delta = centre - angle;
        const clockwise = delta >= 0 ? delta <= 128 : delta < -128;
        angle = (angle + (clockwise ? 1 : -1) * (spec.turnStep ?? 4)) & 255;
    }
    return angle;
}

class FleetShip {
    constructor(_type, _id, _x, _y, _angle, _speed, _settings) {
        this.spec = _settings || SHIP_TYPES[_type];
        this.type = _type;
        this.model = this.spec.sprite;
        this.id = _id;
        this.x = _x;
        this.y = _y;
        this.angle = _angle;
        this.inHangar = false;
        this.launchFrame = 0;
        this.side = _angle < Math.PI ? -1 : 1;
        this.range = this.spec.nearDistance;
        if (this.spec.methods.OnStep === "Flank" || this.spec.methods.OnStep === "WanderingFlank") this.range = 70;
        this.vx = this.vy = 0;
        this.reload = this.spec.reloadTicks ?? 100;
        this.firePending = false;
        this.rotationTick = 0;
        this.driveSector = ShipSector(Math.sin(_angle), -Math.cos(_angle));
        this.driveAngle = this.driveSector * 16;
        this.thrusting = false;
        this.mode = SHIP_METHODS[this.spec.methods.OnStep];
        this.OnHit = SHIP_METHODS[this.spec.methods.OnHit];
        this.OnDecide = SHIP_METHODS[this.spec.methods.OnDecide];
        this.charge = this.spec.initialCharge;
        this.hasWare = false;
        this.state = 0;
        this.shield = true;
        this.nextDecision = 0;
        this.damageTime = null;
    }

    LayerFrame(layer) {
        if (layer.requiresShield && !this.shield) return null;
        const plume = layer.sprite === "SP_STD";
        if (plume && !this.thrusting) return null;
        let sector = 0;
        if (layer.nozzle) {
            const direction = JET_NOZZLES[layer.nozzle - 1][this.driveSector];
            if (!direction) return null;
            sector = direction - 1;
        } else if (layer.directions) {
            sector = layer.turret ? (this.gunAngle ?? 0) >> 4
                : this.driveSector;
        }
        const damaged = this.damageTime !== null && layer.damagedIds;
        const ids = damaged || layer.ids;
        const ticks = damaged ? Math.max(0, Math.round((2 - this.damageTime) * GAME_HZ)) : this.rotationTick;
        const phase = Math.floor(ticks / (damaged ? layer.damagedFrameTicks : layer.frameTicks ?? (plume ? 2 : 4))) % ids.length;
        const id = this.hatchTicks > 0 && layer.sprite === "FJET" ? 2 + Number(this.hatchTicks <= 5) : ids[phase] + sector * (plume ? 2 : 1);
        const [x, y] = layer.offsets[phase % layer.offsets.length];
        const cosine = SHIP_SINE[(sector * 2 + 8) & 31], sine = SHIP_SINE[sector * 2];
        return { id, x: (x * cosine - y * sine) >> 16, y: (x * sine + y * cosine) >> 16 };
    }

    Bearing(_flight) { return Math.atan2(WorldDelta(this.y - _flight.y), WorldDelta(this.x - _flight.x)); }

    SteerOffset(target, dt, sideways) {
        const dx = WorldDelta(this.x - target.x);
        const dy = WorldDelta(this.y - target.y);
        const scale = this.range / (Math.hypot(dx, dy) || 1);
        const x = sideways ? -this.side * dy : dx;
        const y = sideways ? this.side * dx : dy;
        this.Steer(target.x + x * scale, target.y + y * scale, target.vx, target.vy, dt);
    }

    FireAt(flight, system, dx, dy, distance) {
        const speed = (this.spec.shotSpeed ?? ([9, 19, 32, 33].includes(this.spec.type) ? 11 : 7)) * GAME_HZ;
        const emit = (vx, vy, ox = 0, oy = 0) => system.enemyShots.push({ x: this.x + ox, y: this.y + oy,
            vx: this.vx + vx, vy: this.vy + vy, type: this.spec.projectile, frame: this.spec.shotFrame,
            laser: this.spec.fireSound?.startsWith("LASER"), heading: (Math.round(Math.atan2(vx, -vy) * 8 / Math.PI) + 16) % 16,
            age: 0, life: this.spec.projectile ? Math.max(1.5, this.spec.attackRange / speed) : 1.5 });
        if (this.spec.firePattern === "rotatingCross") {
            const phase = Math.floor(this.rotationTick / 6) * Math.PI / 8;
            for (let i = 0; i < 4; i++) {
                const angle = phase + i * Math.PI / 2;
                emit(speed * Math.sin(angle), -speed * Math.cos(angle));
            }
            return true;
        }
        if (["cross", "wingPair", "turret"].includes(this.spec.firePattern)) {
            // $17B76 estimates travel time twice using relative velocity.
            const travelTicks = (x, y) => Math.floor(Math.hypot(Math.floor(x), Math.floor(y)) / (speed / GAME_HZ));
            let time = travelTicks(dx, dy) / GAME_HZ;
            const vx = flight.vx - this.vx;
            const vy = flight.vy - this.vy;
            time = travelTicks(dx + vx * time, dy + vy * time) / GAME_HZ;
            const leadX = dx + vx * time;
            const leadY = dy + vy * time;
            if (this.spec.firePattern !== "cross") {
                const length = Math.hypot(leadX, leadY);
                if (!length) return false;
                const turn = 2 * Math.PI;
                const aim = ShipSector(leadX, leadY);
                const separate = this.spec.layers[0].turret;
                const current = separate ? this.gunAngle ?? 0 : this.driveAngle;
                const heading = TurnShip(current, aim, this.spec);
                this.gunAngle = heading;
                if (!separate) {
                    this.driveAngle = heading;
                    this.driveSector = heading >> 4;
                    this.angle = heading * turn / 256;
                }
                if ((current >> 4) !== aim) return false;
                if (this.spec.firePattern === "turret") {
                    emit(speed * leadX / length, speed * leadY / length);
                    return true;
                }
                const ox = this.spec.gunOffset * Math.cos(this.angle);
                const oy = this.spec.gunOffset * Math.sin(this.angle);
                emit(speed * leadX / length, speed * leadY / length, -ox, -oy);
                emit(speed * leadX / length, speed * leadY / length, ox, oy);
                return true;
            }
            const x = Math.abs(leadX);
            const y = Math.abs(leadY);
            // Axis bins of the 16-direction routine at $17756.
            if ((!x && !y) || (x > y * 13 / 64 && x <= y * 5)) return false;
            emit(0, -speed);
            emit(speed, 0);
            emit(0, speed);
            emit(-speed, 0);
        } else {
            if (!distance) return false;
            emit(dx * speed / distance, dy * speed / distance);
        }
        return true;
    }

    Steer(_x, _y, _vx, _vy, _dt) {
        // $1ADAC takes the weapon callback instead of turning the same hull twice.
        if (this.firePending && !this.spec.layers[0].turret) return;
        const dx = WorldDelta(_x - this.x);
        const dy = WorldDelta(_y - this.y);
        // $1ADAC: normalize the position error, ASR.L #4, add target velocity,
        // subtract own velocity, then halve both acceleration components together.
        const ix = Math.round(dx), iy = Math.round(dy);
        // $60C6 reads the integer high words; $60F0 rounds the numerators.
        const distance = Math.floor(Math.hypot(Math.floor(dx), Math.floor(dy)));
        const cruise = this.spec.driveSpeed ?? 100;
        const targetX = distance ? Math.trunc(ix * cruise / distance) / 16 : 0;
        const targetY = distance ? Math.trunc(iy * cruise / distance) / 16 : 0;
        let ax = targetX + ((_vx || 0) - this.vx) / GAME_HZ;
        let ay = targetY + ((_vy || 0) - this.vy) / GAME_HZ;
        const limit = this.hasWare ? this.spec.loadedAcceleration ?? 2 : this.spec.acceleration ?? 3;
        while (Math.max(Math.abs(ax), Math.abs(ay)) > limit) {
            ax /= 2;
            ay /= 2;
        }
        this.thrusting = _dt > 0 && Math.max(Math.abs(ax), Math.abs(ay)) >= 1 / 65536;
        if (this.thrusting) {
            const target = ShipSector(ax, ay);
            if (this.spec.layers.some(layer => layer.nozzle)) this.driveSector = target;
            else if (this.spec.layers.some(layer => layer.directions)) {
                this.thrusting = (this.driveAngle >> 4) === target;
                this.driveAngle = TurnShip(this.driveAngle, target, this.spec);
                this.driveSector = this.driveAngle >> 4;
                this.angle = this.driveAngle * Math.PI / 128;
                if (!this.thrusting) return;
            }
        }
        this.vx += ax * GAME_HZ * GAME_HZ * _dt;
        this.vy += ay * GAME_HZ * GAME_HZ * _dt;
    }

    ContactWithPlayer(flight, system) {
        const shielded = flight.shieldTicks > 0;
        const destroy = this.spec.destroyedOnContact?.includes(37) ||
            (!shielded && (this.type === "KM" || this.spec.shieldBounceOnContact?.includes(37)));
        if (this.type === "KM" && !shielded) system.Split(this);
        if (this.spec.bounceOnContact?.includes(37) || (shielded && this.spec.shieldBounceOnContact?.includes(37))) {
            if (!destroy) this.Deflect(flight,1000);
        }
        if (destroy) system.RemoveShip(this);
        return Boolean(destroy);
    }

    OverlapsPlayer(flight) {
        return ObjectsOverlap(this, flight, 5 + (this.spec.contactExtent ?? 8));
    }

    Deflect(_shot, otherMass = 300) {
        // $17F86 projects both velocities onto the line between integer positions.
        // The ST shifts 16.16 velocity left three before reading its high word.
        const word = value => (value << 16) >> 16;
        const dx = word(Math.floor(this.x) - Math.floor(_shot.x));
        const dy = word(Math.floor(this.y) - Math.floor(_shot.y));
        const divisor = word(dx * dx + dy * dy);
        if (!divisor) return false;
        const sx = word(Math.floor(this.vx * 8 / GAME_HZ));
        const sy = word(Math.floor(this.vy * 8 / GAME_HZ));
        const px = word(Math.floor(_shot.vx * 8 / GAME_HZ));
        const py = word(Math.floor(_shot.vy * 8 / GAME_HZ));
        const shipDot = word(sx * dx + sy * dy);
        const shotDot = word(px * dx + py * dy);
        const mass = this.spec.mass ?? 300;
        function component(axis, velocity, dot, otherDot, ownMass, otherMass) {
            const normal = Math.trunc(dot * axis / divisor);
            const otherNormal = Math.trunc(otherDot * axis / divisor);
            const exchanged = Math.trunc(((ownMass - otherMass) * normal + 2 * otherMass * otherNormal) / (ownMass + otherMass));
            return (velocity - normal + exchanged) * GAME_HZ / 8;
        }
        this.vx = component(dx, sx, shipDot, shotDot, mass, otherMass);
        this.vy = component(dy, sy, shipDot, shotDot, mass, otherMass);
        _shot.vx = component(dx, px, shotDot, shipDot, otherMass, mass);
        _shot.vy = component(dy, py, shotDot, shipDot, otherMass, mass);
        return false;
    }

    StealWare(system) {
        if (!this.spec.stealsWare || this.hasWare || !system.cargo) return false;
        system.cargo--;
        this.hasWare = true;
        this.state = 5;
        this.nextDecision = 0;
        return true;
    }

    DropCargo(_system) {
        if (this.hasWare) {
            _system.pickups.push({ ware: true, points: 0, x: this.x, y: this.y, vx: this.vx, vy: this.vy, delay: 5 / GAME_HZ });
            this.hasWare = false;
        }
        for (let n = 0; n < this.charge && this.spec.pickupPoints; n++) {
            _system.pickups.push({ x: this.x, y: this.y, ..._system.ScatterVelocity(this), delay: 5 / GAME_HZ, frameTicks: 5 + (_system.RandomWord() & 32767) % 11, points: this.spec.pickupPoints });
        }
        this.charge = 0;
    }

    Step(_flight, _dt, _system, _onFire) {
        this.oldX = this.x;
        this.oldY = this.y;
        if (!_dt) return;
        this.rotationTick += _dt * GAME_HZ;
        this.nextDecision -= _dt;
        this.reload -= _dt * GAME_HZ;
        // $E774..$E840 dispatches one fleet list. $19F0C's unsigned
        // minimum starts at zero, selecting the phase-zero list at $21118.
        if (this.damageTime !== null && this.spec.methods.OnHit === "DropCharge") {
            this.thrusting = false;
            if (!(_system.frame & 3)) this.angle -= Math.PI / 8;
            this.driveSector = ShipSector(Math.sin(this.angle), -Math.cos(this.angle));
        } else if (!(_system.frame & 3)) this.UpdateControl(_flight, _dt, _system, _onFire);
        // $C918 integrates the resulting velocity on every game frame.
        this.x += this.vx * _dt;
        this.y += this.vy * _dt;
    }

    UpdateControl(_flight, _dt, _system, _onFire) {
        this.thrusting = false;
        const dx = WorldDelta(_flight.x - this.x), dy = WorldDelta(_flight.y - this.y);
        const distance = Math.hypot(dx, dy);
        if (!(_system.canteenTicks > 0) && this.spec.canFire && this.reload < 0 && distance >= this.spec.minAttackRange && distance < this.spec.attackRange) this.firePending = true;
        const lostTarget = this.target instanceof FleetShip ? !_system.liveShips.has(this.target)
            : this.target !== _flight && this.target !== _system.activeStation && !_system.pickups.includes(this.target);
        if (this.nextDecision <= 0 || lostTarget) {
            if (this.hasWare && (this.spec.stealsWare || this.spec.wareDestination)) {
                this.target = this.spec.wareDestination === "player" ? _flight : _system.activeStation;
                this.mode = SHIP_METHODS.Follow;
            } else this.target = this.OnDecide(_flight, _dt, _system);
            this.nextDecision = this.spec.decisionSeconds || Infinity;
        }
        if (_system.canteenTicks > 0) this.Steer(this.x + WorldDelta(this.x-_flight.x), this.y + WorldDelta(this.y-_flight.y), 0, 0, _dt);
        else this.mode(this.target, _dt, _system, _flight);
        if (this.spec.collectsAlien || this.spec.wareDestination) {
            for (let i = _system.pickups.length - 1; i >= 0; i--) {
                const item = _system.pickups[i];
                if (item.delay > 0 || !ObjectsOverlap(item, this, 8 + (this.spec.contactExtent ?? 8))) continue;
                if (item.ware) {
                    if (this.hasWare || !this.spec.wareDestination) continue;
                    this.hasWare = true;
                } else {
                    if (!this.spec.collectsAlien || this.charge >= this.spec.maxCharge) continue;
                    this.charge++;
                }
                _system.pickups.splice(i, 1);
                this.nextDecision = 0;
            }
        }
        const shotCount = _system.enemyShots.length;
        if (this.firePending && this.FireAt(_flight, _system, dx, dy, distance)) {
            this.firePending = false;
            this.reload = this.spec.reloadTicks ?? 100;
            if (this.spec.fireSound) {
                for (let i = shotCount; i < _system.enemyShots.length; i++) _onFire?.(this.spec.fireSound);
            }
        }
    }
}

const GAME_HZ = 71.2 / 2; // SM124: one game update every second vertical blank.
const CARGO_PRICES = [250, 500, 750, 1000, 1250, 1500, 1750, 2000]; // BCD table at $152FE.
const TIMER_HZ = 35; // $B758 passes 35 to the game clock initializer $A1EE.
const SECTOR_SIZE = 4096;

// Atari MC generator, file offsets $23746..$23A1B (decrypted).
const MC_KEY = Uint8Array.from("1a3d8521a1602957c1bf9272a671d1132247371187b1f84ce2e5f58cadfa000735ff17ee0ea8019cc1089afbc798a18b95885e054fa741279e8c609bb1af3776c67e16c86e0cbccddace574f259bcbaf81048f84bb39476ead30f6f599c03910c2b8edae918cbeea720fe5707f7ae37fbbbd96907867ce2158cf339c042dfbd6e1aec7a005282af3b1cc1f5d54353bfbdcb1fe28f6315840a56b518f52f62fc89a618f9d18e0e3e97d06a016e2cce7243ae2114c639729cc5a024bcda11a48e623cff0a7dbb48cca7ebbc29a2a3ebaf8ed4edbfbaf9943c30096dc58d19b7a3074fa55bd1ca488971aeda2ebe98d4778cbf6263789366926dc25802f8078b6a7".match(/../g), pair => parseInt(pair, 16));

function McRandom(seed) {
    const rotate = word => ((word << 1) | ((word & 65535) >>> 15)) & 65535;
    const words = new Uint16Array(16);
    for (let i = 0; i < 16; i++) {
        words[i] = seed;
        seed = rotate(seed + 15 - i);
    }
    return (min, max) => {
        let value = 0;
        for (const word of words) value = (value << 1) | ((MC_KEY[(word >>> 4) & 255] >>> (word & 7)) & 1);
        let add = value;
        for (let i = 0; i < 16; i++) {
            words[i] += add + 35;
            add = rotate(add);
        }
        return min + (value & 32767) % (max - min + 1);
    };
}

function SectorIndex(index) { return ((index + 8) & 15) - 8; }

function WorldDelta(delta) {
    const span = SECTOR_SIZE * 16;
    return delta - span * Math.floor(delta / span + 0.5);
}

function _Parameters(_token) {
    return Array.from(_token.matchAll(/\((-?\d*)\)/g), _match => Number(_match[1]));
}

// IDs indexed by the DGPO/DGPS letter decoder at $DA7E and $23EBC.
const SUPPLY_SHAPES = {F:145,Q:142,P:139,L:149,B:138,A:144,R:143,S:141,W:148,C:137,H:146,D:147};
function Crossed(ax, ay, bx, by, radius) {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(ax + t * dx, ay + t * dy) <= radius;
}
// $14502 compares signed integer high words independently on both axes.
function ObjectsOverlap(a, b, extent) {
    return Math.abs(WorldDelta(Math.floor(a.x) - Math.floor(b.x))) <= extent &&
        Math.abs(WorldDelta(Math.floor(a.y) - Math.floor(b.y))) <= extent;
}
class StarSystem {
    constructor(_id, _commands, _random = { state: 1 }) {
        this.random = _random;
        this.liveShips = new Set();
        this.frame = 0;
        this.nextLaunch = 0;
        this.launchRules = [];
        this.launchSettings = new Map();
        this.hangars = new Map();
        this.aliens = 0;
        this.id = _id;
        this.groups = [];
        this.sectors = new Map();
        this.start = [0, 0];
        this.destroyed = new Set();
        this.pickups = [];
        this.objectRules = [];
        this.supplyStates = new Map();
        this.sectorObjects = new Map();
        this.rocks = [];
        this.rockDistance = 0;
        this.rockSector = null;
        this.cargo = 7;
        this.delivered = false;
        this.stations = new Map();
        this.enemyShots = [];
        this.fragments = new Map();
        this.shipSettings = {};
        for (const [name, spec] of Object.entries(SHIP_TYPES)) {
            this.shipSettings[name] = { ...spec, driveSpeed:[8,10,24,25,29].includes(spec.type) ? 200 : 100, canFire: spec.weaponSwitch === "on" || (spec.weaponSwitch === "level" && spec.type === 29) };
        }
        let area = null;
        let single = [];
        let mixed = [];
        let supplies = [], rock = [], hole = [], formationSize = 1;
        let launch = { cap:5, interval:0, radius:1000 };
        for (const token of _commands) {
            const args = _Parameters(token);
            const armed = token[0] === "H" && this.shipSettings[token.slice(1)];
            if (armed) {
                // $DCE8 decodes the type, $20764 replaces its shared parameter record.
                for (const spec of Object.values(this.shipSettings)) {
                    if (spec.type !== armed.type) continue;
                    spec.canFire = spec.weaponSwitch === "on" || spec.weaponSwitch === "level";
                    spec.reloadTicks = 100;
                    spec.turnStep = 8;
                    spec.minAttackRange = 30;
                    spec.attackRange = [24, 34, 9].includes(spec.type) ? 240 : 140;
                    spec.shotSpeed = [32, 33, 9, 19].includes(spec.type) ? 13 : 8;
                    spec.acceleration = 3;
                }
            } else if (/^DF(?:\(|$)/.test(token)) {
                area = args.length ? [args[0], args[1], args[2] ?? args[0], args[3] ?? args[1]] : null;
            } else if (token.startsWith("DGSF")) formationSize = Math.max(1,Math.min(20,args[0] || 1));
            else if (token.startsWith("DGST")) {
                const fields = Array.from(token.matchAll(/\(([^)]*)\)/g), match => match[1]);
                const arg = (i, max, fallback) => fields[i] && args[i] >= 0 && args[i] <= max ? args[i] : fallback;
                launch = {cap:arg(0,255,5), interval:arg(1,255,0), radius:arg(2,4096,1000)};
            } else if (/^F[FOR]ST(?:\(|$)/.test(token)) {
                this.launchRules.push({area, mode:token[1], chance:args[0] ?? 50, launch});
            } else if (token.startsWith("DGPO")) supplies = [token.slice(4)];
            else if (token.startsWith("DGPS")) supplies = [...new Set(token.split("|").slice(1).filter(Boolean))];
            else if (/^DGR(?:\(|$)/.test(token)) rock = args;
            else if (/^DGB(?:\(|$)/.test(token)) hole = args;
            else if (/^F[FOR](?:PO|PS|R|B)(?:\(|$)/.test(token)) {
                const meteor = token[2] === "R", gravity = token[2] === "B";
                this.objectRules.push({area, mode:token[1], chance:args[0] ?? 50, meteor, gravity, data:meteor ? rock : gravity ? hole : supplies});
            } else if (/^DI\w+$/.test(token)) single = [token.slice(2)];
            else if (token.startsWith("DCS") && this.shipSettings[single[0]]) {
                const spec = this.shipSettings[single[0]];
                const values = Array.from(token.matchAll(/\(([^)]*)\)/g), match => match[1]);
                const arg = (i, min, max, fallback) => {
                    const raw = values[i];
                    const value = Number(raw);
                    return raw && Number.isInteger(value) && value >= min && value <= max ? value : fallback;
                };
                if (spec.sprite === "FJET") spec.minesEnabled = token.charCodeAt(3) === 249;
                if (spec.weaponSwitch === "level") spec.canFire = token.charCodeAt(3) === 249;
                spec.reloadTicks = arg(0, 0, 160, 100);
                spec.shotSpeed = arg(1, 1, 14, 7);
                spec.attackRange = arg(2, 50, 240, 149);
                spec.minAttackRange = arg(3, 0, 50, 20);
            } else if (token.startsWith("DCI") && this.shipSettings[single[0]]) {
                const speed = args[0];
                this.shipSettings[single[0]].driveSpeed = speed >= 50 && speed <= 200 ? speed : 100;
                const setting = (i,min,max,fallback) => args[i] >= min && args[i] <= max ? args[i] : fallback;
                const spec = this.shipSettings[single[0]];
                spec.acceleration = setting(1,8,60,48) / 16;
                spec.loadedAcceleration = setting(2,8,60,32) / 16;
                spec.farDistance = setting(3,100,400,200);
                spec.nearDistance = setting(4,30,200,120);
                const turn = args[5];
                this.shipSettings[single[0]].turnStep = turn >= 4 && turn <= 16 ? turn : 8;
            } else if (token.startsWith("DGSM|")) mixed = token.split("|").slice(1).filter(Boolean);
            else if (/^F[FOR]S[FM](?:\(|$)/.test(token)) {
                const types = token[3] === "M" ? mixed : single;
                if (types.length) this.groups.push({ area, types: [...types], mode:token[1], chance:args[0] ?? 50, count:token[3] === "M" ? types.length : formationSize });
            } else if (/^SP(?:\(|$)/.test(token)) this.start = [args[0] ?? 0, args[1] ?? 0];
        }
    }

    RandomWord() {
        const value = this.random.state;
        this.random.state = ((value << 1) | (((value >>> 30) ^ (value >>> 2)) & 1)) >>> 0;
        return this.random.state & 65535;
    }

    RandomVector(min, max) {
        // $17D36 consumes the fractional magnitude, integer magnitude and angle in order.
        const fraction = this.RandomWord();
        const magnitude = (min + (this.RandomWord() & 32767) % (max - min + 1)) * 65536 + fraction;
        const direction = this.RandomWord() & 255;
        function component(index) {
            const sine = Math.trunc(65536 * Math.sin((index & 255) * Math.PI / 128));
            return Math.trunc(magnitude * sine / 65536) / 65536;
        }
        return {x:component(direction), y:-component(direction + 64)};
    }

    ScatterVelocity(parent) {
        const offset = this.RandomVector(0, 1);
        return {vx:parent.vx + offset.x * GAME_HZ, vy:parent.vy + offset.y * GAME_HZ};
    }

    DiskTarget(ship) {
        let closest = 30000;
        let target = null;
        for (const other of this.liveShips) {
            const type = other.spec.type;
            // $2119A initializes bits 2..35, then clears 26, 27 and 28.
            if (type < 2 || type > 35 || (type >= 26 && type <= 28)) continue;
            const dx = WorldDelta(Math.floor(other.x) - Math.floor(ship.x));
            const dy = WorldDelta(Math.floor(other.y) - Math.floor(ship.y));
            const distance = dx * dx + dy * dy;
            if (distance > 0 && distance < closest) {
                closest = distance;
                target = other;
            }
        }
        return target;
    }

    Split(parent) {
        const key = parent.id.split("/")[0];
        const ships = this.sectors.get(key);
        for (let i = 0; i < 3; i++) {
            const child = new FleetShip("KM_FRAGMENT", parent.id + "/" + i, parent.x, parent.y, 0, 0);
            Object.assign(child, this.ScatterVelocity(parent));
            child.angle = Math.atan2(child.vx - parent.vx, parent.vy - child.vy);
            this.liveShips.add(child);
            this.fragments.set(child.id, child);
            ships.push(child);
        }
    }

    Sector(_x, _y) {
        const key = _x + "," + _y;
        if (this.sectors.has(key)) return this.sectors.get(key);
        // A sector stores up to twenty fleet entries ($21CC2); departures originate at its station ($21F2A).
        let seed = (Math.imul(this.id, 2654435761) ^ Math.imul(_x, 73856093) ^ Math.imul(_y, 19349663)) >>> 0;
        function _Random() {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
        }
        const ships = [];
        let ordinal = 0;
        const station = this.Station(_x,_y);
        for (const { area, types, mode, chance, count } of this.groups) {
            const inside = !area || (_x >= area[0] && _y >= area[1] && _x <= area[2] && _y <= area[3]);
            if ((mode === "O" ? inside : !inside) || (mode === "R" && Math.floor(_Random()*101) > chance)) continue;
            for (let i=0;i<count && ships.length<20;i++) {
                const type = types[i % types.length];
                if (!SHIP_TYPES[type]) continue;
                const angle = _Random() * Math.PI * 2;
                const ship = new FleetShip(type,key+"/"+ordinal++,station.x,station.y,angle,0,this.shipSettings[type]);
                ship.inHangar = true;
                ships.push(ship);
            }
        }
        const remaining = ships.filter(_ship => !this.destroyed.has(_ship.id));
        for (const ship of this.fragments.values()) {
            if (ship.id.split("/")[0] === key) remaining.push(ship);
        }
        this.sectors.set(key, remaining);
        this.hangars.set(key, remaining.filter(ship => ship.inHangar));
        for (const ship of remaining) if (!ship.inHangar) this.liveShips.add(ship);
        let settings = {cap:10, interval:50, radius:2000}; // $21C70
        for (const rule of this.launchRules) {
            const a = rule.area;
            const inside = !a || (_x >= a[0] && _y >= a[1] && _x <= a[2] && _y <= a[3]);
            if ((rule.mode === "O" ? !inside : inside) && (rule.mode !== "R" || Math.floor(_Random()*101) <= rule.chance)) settings = rule.launch;
        }
        this.launchSettings.set(key, settings);
        return remaining;
    }

    ReturnToHangar(ship) {
        const queue = this.hangars.get(this.coordinates.join());
        if (this.frame <= ship.launchFrame + 100 || queue.length >= 20) return false;
        // $21DE4 returns the type to the sector reserve. Relaunch constructs a fresh hull.
        const docked = new FleetShip(ship.type, ship.id, ship.x, ship.y, 0, 0, ship.spec);
        docked.inHangar = true;
        const members = this.sectors.get(ship.id.split("/")[0]);
        members[members.indexOf(ship)] = docked;
        this.liveShips.delete(ship);
        ship.removed = true;
        queue.push(docked);
        return true;
    }

    Launch(flight, key) {
        if (this.frame <= this.nextLaunch) return;
        const {cap, interval, radius} = this.launchSettings.get(key);
        const station = this.activeStation;
        const dx = WorldDelta(Math.floor(flight.x) - station.x);
        const dy = WorldDelta(Math.floor(flight.y) - station.y);
        const square = dx*dx + dy*dy;
        if (flight.returnHeight || this.liveShips.size >= cap || square < 10000 || square >= radius*radius) {
            this.nextLaunch = this.frame + 350;
            return;
        }
        this.nextLaunch = this.frame + Math.floor(interval * TIMER_HZ / 10);
        const ship = this.hangars.get(key).shift();
        if (!ship) return;
        const length = Math.floor(Math.sqrt(square));
        ship.x = station.x + Math.trunc(dx*4/length);
        ship.y = station.y + Math.trunc(dy*4/length);
        ship.inHangar = false;
        ship.launchFrame = this.frame;
        ship.driveSector = ship.driveAngle = ship.angle = 0;
        this.liveShips.add(ship);
    }

    Objects(x,y) {
        const key = (x & 15) * 16 + (y & 15);
        if (this.sectorObjects.has(key)) return this.sectorObjects.get(key);
        const rng = McRandom((this.stationSeed ?? 0) + key + 1271);
        const box = {key, x:(x + .5) * SECTOR_SIZE + rng(-1500,1500), y:(y + .5) * SECTOR_SIZE + rng(-1500,1500),
            kind:"N", rockets:rng(1,10), delay:0};
        for (const rule of this.objectRules) {
            const a = rule.area;
            const inside = !a || (x >= a[0] && y >= a[1] && x <= a[2] && y <= a[3]);
            if ((rule.mode === "O" ? inside : !inside) || (rule.mode === "R" && rng(0,100) > rule.chance)) continue;
            if (rule.gravity) box.hole = {x:(x+.5)*SECTOR_SIZE+rng(-1500,1500),y:(y+.5)*SECTOR_SIZE+rng(-1500,1500),
                radius:rule.data[0] || 500, strength:rule.data[1] || 0};
            else if (rule.meteor) box.belt = rule.data;
            else if (rule.data.length) box.kind = rule.data[rng(0,rule.data.length-1)];
        }
        Object.assign(box,this.supplyStates.get(key));
        this.sectorObjects.set(key,box);
        return box;
    }

    Gravity(object, hole, dt) {
        const dx=WorldDelta(hole.x-object.x), dy=WorldDelta(hole.y-object.y);
        const square=dx*dx+dy*dy;
        if (square > hole.radius*hole.radius) return;
        if (square <= 12*12) {
            object.x = this.RandomWord()-32768; object.y = this.RandomWord()-32768;
            object.vx=0; object.vy=0;
            return;
        }
        const shift=[11,10,9,8,7][Math.min(4,Math.max(0,hole.strength))];
        const force=Math.sqrt((hole.radius*hole.radius-square)/square)*GAME_HZ*GAME_HZ/(2**shift);
        object.vx += dx*force*dt;
        object.vy += dy*force*dt;
    }

    UpdateRocks(flight, dt) {
        const b = this.Objects(...this.coordinates);
        if (this.rockSector !== b.key) {
            this.rocks = [];
            this.rockSector = b.key;
            this.rockDistance = Infinity;
        }
        if (!(dt > 0)) return;
        const [count, spread, speed, spacing] = b.belt || [];
        this.rockDistance += Math.hypot(flight.vx, flight.vy) * dt;
        if (count && this.rocks.filter(r => !r.small).length < count && this.rockDistance >= (spacing || 400)) {
            const a = this.RandomWord() * Math.PI / 32768;
            const dir = Math.hypot(flight.vx,flight.vy) > 0 ? Math.atan2(flight.vy,flight.vx) : a;
            const bearing = dir + ((this.RandomWord() / 65535) * 2 - 1) * (spread || 0) * Math.PI / 128;
            const distance = 402 + this.RandomWord()%101;
            const velocity = (this.RandomWord() / 65536 + this.RandomWord() % ((speed || 0) + 1)) * GAME_HZ;
            this.rocks.push({x:flight.x+distance*Math.cos(bearing), y:flight.y+distance*Math.sin(bearing),
                vx:Math.cos(a)*velocity, vy:Math.sin(a)*velocity,
                frame:4+(this.RandomWord()&1),radius:10,small:false,age:0});
            this.rockDistance = 0;
        }
        for (const r of this.rocks) {
            r.oldX = r.x; r.oldY = r.y;
            r.x += r.vx*dt; r.y += r.vy*dt; r.age++;
        }
        this.rocks = this.rocks.filter(r => Math.hypot(WorldDelta(r.x-flight.x),WorldDelta(r.y-flight.y)) < 2500);
    }

    RemoveShip(ship) {
        if (ship.removed) return;
        ship.removed = true;
        this.liveShips.delete(ship);
        if (!this.fragments.delete(ship.id)) this.destroyed.add(ship.id);
        const members = this.sectors.get(ship.id.split("/")[0]);
        const index = members?.indexOf(ship) ?? -1;
        if (index >= 0) members.splice(index,1);
        ship.DropCargo(this);
    }

    BreakRock(r) {
        const n = this.rocks.indexOf(r);
        if (n < 0) return;
        this.rocks.splice(n,1);
        if (!r.small) {
            const count = 1 + this.RandomWord()%3;
            for (let i=0;i<count;i++) this.rocks.push({...r,...this.ScatterVelocity(r),
                small:true,frame:1,radius:5,age:0});
        }
    }

    UseSupply(box, galaxy, flight) {
        const kind = box.kind;
        if (!Object.hasOwn(SUPPLY_SHAPES, kind) || box.delay > 0) return;
        const gear = galaxy.gear;
        if ("QPLBH".includes(kind)) gear[kind] = true;
        if (kind === "R") { gear.missiles++; box.rockets--; }
        if (kind === "C") galaxy.lives++;
        if (kind === "S") flight.shieldTicks += 30*TIMER_HZ;
        if (kind === "D" && this.cargo < 7) this.cargo = Math.min(7, this.cargo*2);
        if (kind === "F") this.canteenTicks = 10*TIMER_HZ;
        if (kind === "A" || kind === "W") {
            for (const pickup of this.pickups) if (Boolean(pickup.ware) === (kind === "W")) pickup.collector = {x:box.x,y:box.y};
        }
        if (kind === "D") box.delay = 30*TIMER_HZ;
        else if (kind === "R" && box.rockets > 0) box.delay = 15;
        else box.kind = "E";
        this.supplyStates.set(box.key,{kind:box.kind,rockets:box.rockets,delay:box.delay});
        return kind;
    }

    Station(x, y) {
        x = SectorIndex(x);
        y = SectorIndex(y);
        const sector = ((x & 15) << 4) | (y & 15);
        if (!this.stations.has(sector)) {
            // $21BE8 allocates 256 stations with independent offsets of -1000..1000.
            const random = McRandom((this.stationSeed || 0) + sector);
            this.stations.set(sector, { sector, x: (x + 0.5) * SECTOR_SIZE + random(-1000, 1000),
                y: (y + 0.5) * SECTOR_SIZE + random(-1000, 1000) });
        }
        return this.stations.get(sector);
    }

    Dock(flight) {
        if (this.delivered) return null;
        // Station half-extents (10,10) at $2250E, player (5,5).
        const dock = this.nearStations.find(station => ObjectsOverlap(station, flight, 15));
        if (!dock) return null;
        // $22148..$22164 accepts a repeat only after more than 135 ticks.
        if (dock.lastContact !== undefined && this.frame - dock.lastContact <= 135) return null;
        dock.lastContact = this.frame;
        if (dock === this.destination && !this.cargo) return null;
        this.cargo = 0;
        this.delivered = dock === this.destination;
        return this.delivered ? "WINS" : "FALSEPUT";
    }

    AdvancePickup(item, flight, dt) {
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        // Cargo ejected by a player or destroyed ship ($196F6) and aliens
        // ($19886) both use 8. The separate launcher at $1954E uses 10.
        return ObjectsOverlap(item, flight, 5 + 8);
    }

    AdvanceContact(item, flight, oldX, oldY, dt, radius) {
        const x = WorldDelta(item.x - oldX);
        const y = WorldDelta(item.y - oldY);
        item.x = oldX + x + item.vx * dt;
        item.y = oldY + y + item.vy * dt;
        const dx = item.vx * dt - (flight.x - oldX);
        const dy = item.vy * dt - (flight.y - oldY);
        const length = dx * dx + dy * dy;
        const t = length ? Math.max(0, Math.min(1, -(x * dx + y * dy) / length)) : 0;
        return Math.hypot(x + t * dx, y + t * dy) <= radius;
    }

    AdvanceEnemyShot(shot, flight, oldX, oldY, dt) {
        shot.age += dt;
        shot.life -= dt;
        if (shot.mine) return this.AdvanceContact(shot, flight, oldX, oldY, dt, 8);
        shot.x = oldX + WorldDelta(shot.x - oldX) + shot.vx * dt;
        shot.y = oldY + WorldDelta(shot.y - oldY) + shot.vy * dt;
        const extent = shot.type === 60 ? 5 : shot.laser ? 2 : 4;
        return ObjectsOverlap(shot, flight, 5 + extent);
    }

    EjectCargo(flight, shot) {
        if (!this.cargo) return false;
        this.cargo--;
        this.pickups.push({ ware: true, points: 0, x: flight.x, y: flight.y,
            vx: shot.vx, vy: shot.vy, delay: 5 / GAME_HZ });
        return true;
    }

    Step(_flight, _dt, _onHit, _onImpact, _onFire) {
        const sx = Math.floor(_flight.x / SECTOR_SIZE);
        const sy = Math.floor(_flight.y / SECTOR_SIZE);
        this.visible = [];
        this.nearStations = [];
        const coordinates = [SectorIndex(sx), SectorIndex(sy)];
        if (coordinates.join() !== this.coordinates?.join()) {
            this.nextLaunch = 0;
            // $224A4 constructs the active station anew on sector entry.
            if (this.activeStation) delete this.activeStation.lastContact;
        }
        this.coordinates = coordinates;
        if (_dt > 0) this.frame++;
        this.activeStation = this.Station(sx, sy);
        this.nearSupplies = [];
        this.UpdateRocks(_flight, _dt);
        if (this.canteenTicks > 0 && _dt > 0) this.canteenTicks--;
        for (let y = sy - 1; y <= sy + 1; y++) {
            for (let x = sx - 1; x <= sx + 1; x++) {
                if (x === sx && y === sy) {
                    this.Sector(...coordinates);
                }
                this.nearStations.push(this.Station(x, y));
                const box = this.Objects(SectorIndex(x),SectorIndex(y));
                this.nearSupplies.push(box);
                if (box.delay > 0 && _dt > 0) {
                    box.delay--;
                    this.supplyStates.get(box.key).delay = box.delay;
                }
            }
        }
        for (const pickup of this.pickups) {
            if (pickup.collector) {
                const dx = WorldDelta(pickup.collector.x - pickup.x), dy = WorldDelta(pickup.collector.y - pickup.y);
                const scale = Math.min(GAME_HZ, 180 / (Math.hypot(dx,dy) || 1));
                pickup.vx = dx*scale; pickup.vy = dy*scale;
            }
            pickup.x = _flight.x + WorldDelta(pickup.x - _flight.x);
            pickup.y = _flight.y + WorldDelta(pickup.y - _flight.y);
        }
        const hole = this.Objects(...this.coordinates).hole;
        if (hole && _dt) this.Gravity(_flight,hole,_dt);
        // A moving ship retains its identity independently of its birth sector.
        for (const ships of this.sectors.values()) {
            for (let i = ships.length - 1; i >= 0; i--) {
                const ship = ships[i];
                if (ship.inHangar) continue;
                ship.x = _flight.x + WorldDelta(ship.x - _flight.x);
                ship.y = _flight.y + WorldDelta(ship.y - _flight.y);
                if (ship.damageTime !== null) ship.damageTime = Math.max(0, ship.damageTime - _dt);
                const expired = ship.damageTime === 0;
                const dispersed = ship.spec.disperseDistance &&
                    Math.hypot(ship.x - _flight.x, ship.y - _flight.y) >= ship.spec.disperseDistance;
                let destroyed = expired || dispersed;
                if (!destroyed) {
                    const oldState = ship.state;
                    ship.Step(_flight, _dt, this, _onFire);
                    if (_dt && ship.hasWare && ship.target === this.activeStation &&
                        ObjectsOverlap(ship, this.activeStation, 10 + (ship.spec.contactExtent ?? 8))) {
                        if (ship.type === "GL" || ship.type === "WI") {
                            if (this.ReturnToHangar(ship)) continue;
                        } else {
                            ship.hasWare = false;
                            ship.nextDecision = 0;
                        }
                    }
                    if (ship.type === "F" && ship.spec.minesEnabled && ship.state === 2 && oldState !== 2) ship.hatchTicks = 10;
                    if (ship.hatchTicks > 0 && _dt && --ship.hatchTicks === 0) {
                        this.enemyShots.push({mine:true, x:ship.x,y:ship.y,vx:_flight.vx,vy:_flight.vy,age:0,life:10});
                    }
                    if (hole && _dt) this.Gravity(ship,hole,_dt);
                    const hit = _flight.shots.findIndex(shot => ObjectsOverlap(shot, ship, (shot.guided ? 4 : 6) + (ship.spec.contactExtent ?? 8)));
                    if (hit >= 0) {
                        const [shot] = _flight.shots.splice(hit, 1);
                        destroyed = ship.OnHit(this, shot);
                        if (!destroyed && ship.spec.hitSound) _onImpact?.(ship, shot);
                    }
                }
                if (destroyed) {
                    ship.removed = true;
                    ships.splice(i, 1);
                    this.liveShips.delete(ship);
                    if (!this.fragments.delete(ship.id)) this.destroyed.add(ship.id);
                    ship.DropCargo(this);
                    const awardPoints = !dispersed && (!expired || ship.spec.methods.OnHit === "JetHit");
                    _onHit?.(ship, ship.vx, ship.vy, awardPoints);
                } else if (Math.abs(ship.x - _flight.x) <= SECTOR_SIZE + 256 &&
                    Math.abs(ship.y - _flight.y) <= SECTOR_SIZE + 256) this.visible.push(ship);
            }
        }
        for (let i=0;i<this.visible.length;i++) {
            const a=this.visible[i];
            if (a.removed) continue;
            for (let j=i+1;j<this.visible.length;j++) {
                const b=this.visible[j];
                if (b.removed) continue;
                if (!ObjectsOverlap(a, b, (a.spec.contactExtent ?? 8) + (b.spec.contactExtent ?? 8))) continue;
                const destroyA=a.spec.destroyedOnContact?.includes(b.spec.type), destroyB=b.spec.destroyedOnContact?.includes(a.spec.type);
                if (destroyB) { this.RemoveShip(b); _onHit?.(b,b.vx,b.vy,false); }
                if (destroyA) { this.RemoveShip(a); _onHit?.(a,a.vx,a.vy,false); break; }
            }
        }
        this.visible = this.visible.filter(ship=>!ship.removed);
        // In phase zero $E78E visits the fleet before the station.
        if (_dt && !(this.frame & 3)) this.Launch(_flight, coordinates.join());
    }
}

class Galaxy {
    constructor() {
        this.returnHeight = 0;
        this.score = 0;
        this.lives = 3;
        this.gear = {missiles:0};
        this.visited = new Set();
        this.number = 23 + Math.floor(Math.random() * 154);
        this.suffix = Math.floor(Math.random() * 3);

        this.random = { state: (Math.random() * 0x100000000) >>> 0 || 1 };
        this.systems = SYSTEM_COMMANDS.map((_commands, _index) => new StarSystem(_index + 1, _commands, this.random));
    }

    get code() {
        return String(this.number).padStart(3, "0") + "ABC"[this.suffix];
    }

    AddScore(points) {
        this.score = Math.min(9999999, this.score + points);
    }

    Dock(flight) {
        const system = this.current;
        const quantity = system.cargo;
        const result = system.Dock(flight);
        if (result === "WINS") {
            const freight = quantity * CARGO_PRICES[(system.id - 1) >> 3] * (this.gear.H ? 2 : 1);
            this.AddScore(freight);
            // $445C: integer interest on the balance including this delivery.
            const interest = Math.floor(this.score * 9 / 2400);
            this.AddScore(interest);
            const contribution = 100;
            this.score = Math.max(0, this.score - contribution);
            this.statement = { freight, interest, contribution, balance: this.score };
        }
        return result;
    }

    get completed() {
        return this.systems.every(system => system.delivered);
    }

    get monthlyPension() {
        // $0FAC: multiply the balance by ten, then divide by 1200.
        return Math.floor(this.score / 120);
    }

    MapCells() {
        const cells = this.systems.map(system => system.id);
        const seed = this.number * 3 + this.suffix;
        const random = McRandom(seed + 0x1963);
        for (let i = 0; i < 400; i++) {
            const a = random(0, 63);
            let b;
            do { b = random(0, 63); } while (a === b);
            [cells[a], cells[b]] = [cells[b], cells[a]];
        }
        return cells;
    }

    StationSeed(id) {
        return (this.number * 3 + this.suffix) * 64 + this.MapCells()[id - 1] - 1;
    }

    CanEnter(_id) {
        const system = this.systems[_id - 1];
        if (!system || system.delivered) return false;
        const delivered = this.systems.filter(system => system.delivered).length;
        return delivered === 0 ? _id === 1 : ((_id - 1) >> 3) <= (delivered >> 3);
    }

    CompleteNextSystem(preferredId) {
        const available = this.systems.filter(system => !system.delivered && this.CanEnter(system.id));
        const untouched = available.filter(system => !this.visited.has(system.id));
        const candidates = untouched.length ? untouched : available;
        const system = candidates.find(system => system.id === preferredId) ?? candidates[0];
        if (!system) return null;
        system.delivered = true;
        system.cargo = 0;
        this.visited.add(system.id);
        return system.id;
    }

    Save(_flight) {
        if (_flight && this.current) {
            this.current.position = [_flight.x, _flight.y];
            this.returnHeight = _flight.returnHeight;
        }
        const systems = this.systems.filter(_system => _system.delivered || _system.position || _system.destroyed.size)
            .map(_system => ({ id: _system.id, delivered: _system.delivered, cargo: _system.cargo, supplies:[..._system.supplyStates], aliens: _system.aliens, position: _system.position, destroyed: [..._system.destroyed], pickups: _system.pickups,
                damagedShips: [..._system.sectors.values()].flat().filter(ship => ship.damageTime !== null || !ship.shield || ship.hasWare || ship.charge !== ship.spec.initialCharge)
                    .map(({ id, x, y, vx, vy, angle, shield, charge, damageTime, hasWare }) => ({ id, x, y, vx, vy, angle, shield, charge, damageTime, hasWare })),
                fragments: [..._system.fragments.values()].map(({ id, x, y, vx, vy }) => ({ id, x, y, vx, vy })) }));
        return { version: 2, systems, gear:{...this.gear}, returnHeight: this.returnHeight, randomState: this.random.state, number: this.number, suffix: this.suffix, score: this.score, lives: this.lives, visited: [...this.visited] };
    }

    Restore(saved) {
        if (![1, 2].includes(saved?.version) || !Array.isArray(saved.systems)) return;
        for (const key of ["Q","P","L","B","H"]) this.gear[key] = saved.gear?.[key] === true;
        this.gear.missiles = Number.isSafeInteger(saved.gear?.missiles) ? Math.max(0,saved.gear.missiles) : 0;
        const height = saved.returnHeight;
        this.returnHeight = Number.isInteger(height) && height > 192 && height <= 600 && height % 3 === 0 ? height : 0;
        if (Number.isInteger(saved.randomState) && saved.randomState > 0 && saved.randomState <= 0xffffffff) this.random.state = saved.randomState;
        if (Number.isInteger(saved.number) && saved.number >= 23 && saved.number <= 176) this.number = saved.number;
        if (Number.isSafeInteger(saved.lives) && saved.lives >= 0) this.lives = saved.lives;
        if ([0, 1, 2].includes(saved.suffix)) this.suffix = saved.suffix;
        if (Number.isSafeInteger(saved.score) && saved.score >= 0) this.score = saved.score;
        this.visited = new Set((Array.isArray(saved.visited) ? saved.visited : saved.systems.map(system => system?.id))
            .filter(id => Number.isInteger(id) && this.systems[id - 1]));
        for (const record of saved.systems) {
            const system = this.systems[record?.id - 1];
            if (!system || !Number.isInteger(record.id)) continue;
            // Restoring a ship builds its sector and caches the station coordinates.
            system.stationSeed = this.StationSeed(system.id);
            system.delivered = record.delivered === true;
            if (Number.isInteger(record.aliens) && record.aliens >= 0 && record.aliens <= 40) system.aliens = record.aliens;
            if (Number.isInteger(record.cargo) && record.cargo >= 0 && record.cargo <= 65535) system.cargo = record.cargo;
            for (const entry of Array.isArray(record.supplies) ? record.supplies : []) {
                if (!Array.isArray(entry)) continue;
                const [key,state] = entry;
                if (Number.isInteger(key) && key >= 0 && key < 256 && state && ["E","D","R"].includes(state.kind)
                    && Number.isInteger(state.rockets) && state.rockets >= 0 && state.rockets <= 10
                    && Number.isInteger(state.delay) && state.delay >= 0 && state.delay <= 30*TIMER_HZ)
                    system.supplyStates.set(key,{kind:state.kind,rockets:state.rockets,delay:state.delay});
            }
            if (Array.isArray(record.position) && record.position.length === 2 &&
                record.position.every(_n => Number.isFinite(_n) && Math.abs(_n) < 1e9)) {
                system.position = record.position.map(value => {
                    if (saved.version === 2) return value;
                    const sector = Math.floor(value / 768 + 0.5);
                    return (sector + 0.5) * SECTOR_SIZE + value - sector * 768;
                });
            }
            for (const f of Array.isArray(record.fragments) ? record.fragments : []) {
                if (!f || !/^-?\d+,-?\d+\/\d+\/[0-2]$/.test(f.id) || ![f.x, f.y, f.vx, f.vy].every(Number.isFinite)) continue;
                const ship = new FleetShip("KM_FRAGMENT", f.id, f.x, f.y, Math.atan2(f.vx, -f.vy), 0);
                ship.vx = f.vx;
                ship.vy = f.vy;
                system.fragments.set(f.id, ship);
            }
            if (Array.isArray(record.pickups)) system.pickups = record.pickups.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y) &&
                ((p.ware === true && p.points === 0 && Number.isFinite(p.delay) && p.delay >= 0) ||
                    (Number.isSafeInteger(p.points) && p.points > 0)) && Number.isFinite(p.vx) && Number.isFinite(p.vy));
            for (const item of system.pickups) {
                if (!Number.isInteger(item.frameTicks) || item.frameTicks < 5 || item.frameTicks > 15) item.frameTicks = 8;
                if (!Number.isInteger(item.animationTick) || item.animationTick < 0) item.animationTick = 0;
            }
            if (Array.isArray(record.destroyed)) {
                system.destroyed = new Set(record.destroyed.filter(_id => typeof _id === "string" && /^-?\d+,-?\d+\/\d+$/.test(_id)));
            }
            for (const d of Array.isArray(record.damagedShips) ? record.damagedShips : []) {
                if (!d || typeof d.id !== "string" || !/^-?\d+,-?\d+\/\d+$/.test(d.id) ||
                    ![d.x, d.y, d.vx, d.vy, d.angle].every(Number.isFinite)) continue;
                const [sx, sy] = d.id.split("/")[0].split(",").map(Number);
                if (sx !== SectorIndex(sx) || sy !== SectorIndex(sy)) continue;
                const ship = system.Sector(sx, sy).find(candidate => candidate.id === d.id);
                if (!ship) continue;
                if (ship.spec.stealsWare || ship.spec.wareDestination) ship.hasWare = d.hasWare === true;
                if (ship.spec.methods.OnHit === "Shield" && d.shield === false) {
                    ship.shield = false;
                    if (Number.isInteger(d.charge) && d.charge >= 0 && d.charge <= ship.spec.maxCharge) ship.charge = d.charge;
                } else if (["JetHit", "DropCharge"].includes(ship.spec.methods.OnHit) &&
                    Number.isFinite(d.damageTime) && d.damageTime > 0 && d.damageTime <= 2) {
                    ship.damageTime = d.damageTime;
                    ship.charge = 0;
                } else if (ship.hasWare || (Number.isInteger(d.charge) && d.charge !== ship.spec.initialCharge && d.charge <= ship.spec.maxCharge && d.charge >= 0)) {
                    if (Number.isInteger(d.charge) && d.charge >= 0 && d.charge <= ship.spec.maxCharge) ship.charge = d.charge;
                } else continue;
                Object.assign(ship, { x: d.x, y: d.y, vx: d.vx, vy: d.vy, angle: d.angle });
                ship.inHangar = false;
                ship.launchFrame = 0;
                system.liveShips.add(ship);
                const queue = system.hangars.get([sx,sy].join());
                const index = queue.indexOf(ship);
                if (index >= 0) queue.splice(index, 1);
                ship.driveSector = ShipSector(Math.sin(d.angle), -Math.cos(d.angle));
                ship.driveAngle = ship.driveSector * 16;
                if (ship.spec.methods.OnHit === "JetHit") {
                    ship.mode = SHIP_METHODS.Follow;
                    ship.state = 1;
                }
            }
        }
    }

    Enter(_id, _flight) {
        const system = this.systems[_id - 1];
        if (!system) throw new RangeError("Unknown system " + _id);
        if (this.current && this.current !== this.systems[_id-1]) this.current.position = [_flight.x, _flight.y];
        if (this.current) this.current.enemyShots.length = 0;
        this.current = system;
        if (this.returnHeight && this.lives) {
            _flight.returnHeight = this.returnHeight;
            _flight.shieldTicks = 0;
        }
        const seed = this.StationSeed(_id);
        system.stationSeed = seed;
        const random = McRandom(seed);
        system.destination = system.Station(random(1, 14), random(1, 14));
        this.visited.add(_id);
        let position = system.position;
        if (!position) {
            // SP ($E1CA) adds a random vector of length 2000..2001 to the station.
            const station = system.Station(...system.start);
            const offset = system.RandomVector(2000, 2000);
            position = [station.x + offset.x, station.y + offset.y];
        }
        [_flight.x, _flight.y] = position;
        _flight.vx = _flight.vy = 0;
        _flight.shots.length = 0;
        system.Step(_flight, 0);
    }
}
