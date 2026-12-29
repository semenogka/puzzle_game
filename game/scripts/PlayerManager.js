
globalThis.PlayerManager = {
    keys: new Set(),
    velocityY: 0,
    velocityX: 0,
    onGround: false,
    support: null,
    speed: 600,
    acceleration: 4000,
    friction: 5000,
    airResistance: 2000,
    jumpForce: 950,
    gravity: 2400,
    coyoteTimeDuration: 0.1,
    coyoteTimer: 0,
    jumpBufferDuration: 0.12,
    jumpBufferTimer: 0,
    lastStandingBox: null,
    maxCollisionIterations: 12,
    crushed: false,
    runPlaying: false,
    facing: 1,
    stepTimer: 0,
    trailTimer: 0,
    inputBound: false,
    solids: [],
    joined: [],
    boundCache: [],
    boundCount: 0,
    polyAxes: new Float64Array(24),
    boxShapes: {
        Triangle: { ox: 0.5, oy: 0.5, pts: [0.5139775390625, 0, 0.5268650385423097, 0, 0.9760000727220031, 1, 0.04400000095367432, 1] },
        Angle: { ox: 0.5, oy: 0.5, pts: [0.044000000953674304, 0, 0.59270703125, 0, 0.1028749767130068, 1, 0.05199997671300661, 1] },
        Angle2: { ox: 0.5, oy: 0.5, pts: [0, 0, 1, 0, 1, 1, 0.4814326171875, 0.529052734375] },
        Cut: { ox: 0.5, oy: 0.5, pts: [0.5563037109375, 0, 1, 0, 1, 1, 0, 1] },
        Cut2: { ox: 0.5, oy: 0.5, pts: [0.7993857421875, 0, 1, 0, 1, 1, 0, 1] },
        Angle3: { ox: 0.5, oy: 0.5, pts: [0, 0, 0.34081640625, 0.35339453125, 1, 1, 0, 1] },
        Cut3: { ox: 0.5, oy: 0.5, pts: [0, 0, 1, 0, 1, 1, 0.6422939453125, 1] },
        Triangle2: { ox: 0.5, oy: 0.5, pts: [0.4979775875438355, 0.02400006155534356, 0.5188653313376708, 0.02799991515766305, 0.8760002414530035, 0.7920000931479733, 0.852000276184088, 0.9960000121203338, 0, 1] },
        Boot: { ox: 0.724, oy: 0.176, pts: [0.712, 0, 1, 0, 1, 1, 0, 1, 0, 0.832] },
        new: { ox: 0.724, oy: 0.176, pts: [0.22799998950958264, 0, 1, 0, 1, 1, 0, 1, 0, 0.832] }
    },
    box2Shapes: {
        Triangle: { ox: 0.5, oy: 0.5, pts: [0.5139775390625, 0, 0.550865234375, 0, 1, 1, 0, 1] },
        Angle: { ox: 0.5, oy: 0.5, pts: [0, 0, 0.59270703125, 0, 0.050875, 0.9817841796875, 0, 1] },
        Angle2: { ox: 0.5, oy: 0.5, pts: [0, 0, 1, 0, 1, 1, 0.4814326171875, 0.529052734375] },
        Cut: { ox: 0.5, oy: 0.5, pts: [0.5563037109375, 0, 1, 0, 1, 1, 0, 1] },
        Cut2: { ox: 0.5, oy: 0.5, pts: [0.7993857421875, 0, 1, 0, 1, 1, 0, 1] },
        Angle3: { ox: 0.5, oy: 0.5, pts: [0, 0, 0.34081640625, 0.35339453125, 1, 1, 0, 1] },
        Cut3: { ox: 0.5, oy: 0.5, pts: [0, 0, 1, 0, 1, 1, 0.6422939453125, 1] }
    },

    reset() {
        this.keys.clear();
        this.velocityY = 0;
        this.velocityX = 0;
        this.onGround = false;
        this.support = null;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.lastStandingBox = null;
        this.crushed = false;
        this.runPlaying = false;
        this.facing = 1;
        this.stepTimer = 0;
        this.trailTimer = 0;
        globalThis.SoundManager?.stopAll();
    },

    initialize(runtime) {
        this.runtime = runtime;

        if (!this.inputBound) {
            this.inputBound = true;

            runtime.addEventListener("keydown", (event) => {
                this.keys.add(event.code.toLowerCase());
                this.keys.add(event.key.toLowerCase());
            });

            runtime.addEventListener("keyup", (event) => {
                this.keys.delete(event.code.toLowerCase());
                this.keys.delete(event.key.toLowerCase());
            });

            runtime.addEventListener("layoutstart", () => this.reset());
        }

        this.reset();
    },

    gravitySign() {
        const manager = globalThis.GravityManager;

        if (!manager || !manager.active || !manager.flipPlayer) return 1;
        if (!this.runtime || manager.layoutName !== this.runtime.layout?.name) return 1;

        return manager.playerSign === -1 ? -1 : 1;
    },

    updateHorizontalVelocity(deltaTime) {
        let velocityX = 0;

        if (this.keys.has("keya") || this.keys.has("arrowleft")) {
            velocityX -= this.speed;
        }

        if (this.keys.has("keyd") || this.keys.has("arrowright")) {
            velocityX += this.speed;
        }

        const currentFriction = velocityX === 0
            ? (this.onGround ? this.friction : this.airResistance)
            : this.acceleration;

        if (this.velocityX < velocityX) {
            this.velocityX = Math.min(this.velocityX + currentFriction * deltaTime, velocityX);
        } else if (this.velocityX > velocityX) {
            this.velocityX = Math.max(this.velocityX - currentFriction * deltaTime, velocityX);
        }

        return this.velocityX * deltaTime;
    },

    fill(grounds, boxes) {
        const list = this.solids;
        let count = 0;

        if (grounds) {
            for (let i = 0; i < grounds.length; i++) list[count++] = grounds[i];
        }

        if (boxes) {
            for (let i = 0; i < boxes.length; i++) list[count++] = boxes[i];
        }

        for (let i = count; i < list.length; i++) list[i] = null;

        list.length = count;
        return list;
    },

    join(list, extra) {
        const out = this.joined;
        let count = 0;

        if (list) {
            for (let i = 0; i < list.length; i++) out[count++] = list[i];
        }

        if (extra) out[count++] = extra;

        for (let i = count; i < out.length; i++) out[i] = null;

        out.length = count;
        return out;
    },

    cacheBounds(obstacles) {
        const cache = this.boundCache;
        const count = obstacles.length;

        for (let i = 0; i < count; i++) {
            const obstacle = obstacles[i];
            let rect = cache[i];

            if (!rect) {
                rect = { left: 0, right: 0, top: 0, bottom: 0, inst: null };
                cache[i] = rect;
            }

            if (!obstacle) {
                rect.inst = null;
                rect.shaped = false;
                continue;
            }

            const shape = this.shapeOf(obstacle);

            if (shape) {
                this.placeShape(rect, obstacle, shape);
                rect.shaped = true;
                rect.tilted = false;
                rect.inst = obstacle;
                continue;
            }

            rect.shaped = false;
            const angle = obstacle.angle || 0;

            if (this.aligned(angle)) {
                const box = this.normalized(obstacle.getBoundingBox());

                rect.left = box.left;
                rect.right = box.right;
                rect.top = box.top;
                rect.bottom = box.bottom;
                rect.tilted = false;
            } else {
                rect.x = obstacle.x;
                rect.y = obstacle.y;
                rect.hw = Math.abs(obstacle.width || 0) / 2;
                rect.hh = Math.abs(obstacle.height || 0) / 2;
                rect.cos = Math.cos(angle);
                rect.sin = Math.sin(angle);
                rect.tilted = rect.hw > 0 && rect.hh > 0;
            }

            rect.inst = obstacle;
        }

        for (let i = count; i < this.boundCount; i++) {
            if (cache[i]) cache[i].inst = null;
        }

        this.boundCount = count;
        return cache;
    },

    handleJump(player, boxes, solidObstacles, deltaTime) {
        const jumpPressed = this.keys.has("space") ||
                            this.keys.has("keyw") ||
                            this.keys.has("arrowup");

        if (this.onGround) {
            this.coyoteTimer = this.coyoteTimeDuration;
        } else {
            this.coyoteTimer = Math.max(0, this.coyoteTimer - deltaTime);
        }

        if (jumpPressed && this.coyoteTimer > 0) {
            const playerBox = player.getBoundingBox();

            for (const obstacle of solidObstacles) {
                if (!boxes.includes(obstacle)) continue;

                const obstacleBox = obstacle.getBoundingBox();

                const isStanding =
                    playerBox.bottom >= obstacleBox.top - 2 &&
                    playerBox.bottom <= obstacleBox.top + 15 &&
                    playerBox.right > obstacleBox.left &&
                    playerBox.left < obstacleBox.right;

                if (isStanding) {
                    globalThis.BoxManager.lockAfterJump(obstacle);
                    this.lastStandingBox = null;
                    break;
                }
            }

            this.velocityY = -this.jumpForce * this.gravitySign();
            this.onGround = false;
            this.coyoteTimer = 0;

            globalThis.SoundManager?.play("jump");
            globalThis.EffectManager?.jump(this.runtime, player);

            return true;
        }

        return false;
    },

    shapeOf(inst) {
        const type = inst?.objectType?.name;
        const table = type === "Box" ? this.boxShapes : type === "Box2" ? this.box2Shapes : null;
        if (!table) return null;
        return table[inst.animationName] || null;
    },

    placeShape(rect, inst, shape) {
        const w = inst.width || 0;
        const h = inst.height || 0;
        const cos = Math.cos(inst.angle || 0);
        const sin = Math.sin(inst.angle || 0);
        const src = shape.pts;
        const dst = rect.pts || (rect.pts = []);
        const n = src.length >> 1;

        for (let i = 0; i < n; i++) {
            const lx = (src[i * 2] - shape.ox) * w;
            const ly = (src[i * 2 + 1] - shape.oy) * h;
            dst[i * 2] = inst.x + lx * cos - ly * sin;
            dst[i * 2 + 1] = inst.y + lx * sin + ly * cos;
        }

        rect.n = n;
    },

    polyHit(playerBox, pose) {
        const pts = pose.pts;
        const n = pose.n || 0;
        if (!pts || n < 3) return null;

        const pcx = (playerBox.left + playerBox.right) / 2;
        const pcy = (playerBox.top + playerBox.bottom) / 2;
        const pw = (playerBox.right - playerBox.left) / 2;
        const ph = (playerBox.bottom - playerBox.top) / 2;
        const axes = this.polyAxes;
        let axisCount = 2;

        axes[0] = 1;
        axes[1] = 0;
        axes[2] = 0;
        axes[3] = 1;

        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const ex = pts[j * 2] - pts[i * 2];
            const ey = pts[j * 2 + 1] - pts[i * 2 + 1];
            const len = Math.hypot(ex, ey);
            if (len < 0.001) continue;
            const slot = axisCount * 2;
            if (slot + 1 >= axes.length) break;
            axes[slot] = ey / len;
            axes[slot + 1] = -ex / len;
            axisCount++;
        }

        let best = Infinity;
        let pushX = 0;
        let pushY = 0;
        const sign = this.gravitySign();

        for (let a = 0; a < axisCount; a++) {
            const nx = axes[a * 2];
            const ny = axes[a * 2 + 1];
            let minP = Infinity;
            let maxP = -Infinity;

            for (let i = 0; i < n; i++) {
                const d = pts[i * 2] * nx + pts[i * 2 + 1] * ny;
                if (d < minP) minP = d;
                if (d > maxP) maxP = d;
            }

            const center = pcx * nx + pcy * ny;
            const radius = pw * Math.abs(nx) + ph * Math.abs(ny);
            const overlap = Math.min(center + radius, maxP) - Math.max(center - radius, minP);

            if (overlap <= 0) return null;
            if (overlap >= best) continue;

            best = overlap;

            const mid = (minP + maxP) / 2;
            let direction = center > mid ? 1 : center < mid ? -1 : 0;
            if (direction === 0) direction = ny * sign > 0 ? -1 : 1;

            pushX = nx * direction * overlap;
            pushY = ny * direction * overlap;
        }

        return { pen: best, pushX, pushY };
    },

    aligned(angle) {
        const turn = Math.abs(angle || 0) % (Math.PI / 2);
        const delta = Math.min(turn, Math.PI / 2 - turn);

        return delta < 0.02;
    },

    orientedHit(playerBox, pose) {
        const pcx = (playerBox.left + playerBox.right) / 2;
        const pcy = (playerBox.top + playerBox.bottom) / 2;
        const pw = (playerBox.right - playerBox.left) / 2;
        const ph = (playerBox.bottom - playerBox.top) / 2;
        const ax = pose.cos;
        const ay = pose.sin;
        const bx = -pose.sin;
        const by = pose.cos;
        const axes = [
            [1, 0],
            [0, 1],
            [ax, ay],
            [bx, by]
        ];

        let best = Infinity;
        let pushX = 0;
        let pushY = 0;
        const sign = this.gravitySign();

        for (let i = 0; i < axes.length; i++) {
            const nx = axes[i][0];
            const ny = axes[i][1];
            const playerRadius = pw * Math.abs(nx) + ph * Math.abs(ny);
            const obstacleRadius = pose.hw * Math.abs(ax * nx + ay * ny) + pose.hh * Math.abs(bx * nx + by * ny);
            const delta = (pcx - pose.x) * nx + (pcy - pose.y) * ny;
            const overlap = playerRadius + obstacleRadius - Math.abs(delta);

            if (overlap <= 0) return null;
            if (overlap >= best) continue;

            best = overlap;

            let direction = delta > 0 ? 1 : delta < 0 ? -1 : 0;

            if (direction === 0) direction = ny * sign > 0 ? -1 : 1;

            pushX = nx * direction * overlap;
            pushY = ny * direction * overlap;
        }

        return {
            pen: best,
            pushX,
            pushY
        };
    },

    normalized(box) {
        let left = box.left;
        let right = box.right;
        let top = box.top;
        let bottom = box.bottom;

        if (right < left) {
            const swap = left;
            left = right;
            right = swap;
        }

        if (bottom < top) {
            const swap = top;
            top = bottom;
            bottom = swap;
        }

        return { left, right, top, bottom };
    },

    actorBox(player) {
        const width = Math.abs(player.width || 0);
        const height = Math.abs(player.height || 0);

        if (width < 1 || height < 1) {
            return this.normalized(player.getBoundingBox());
        }

        return {
            left: player.x - width / 2,
            right: player.x + width / 2,
            top: player.y - height / 2,
            bottom: player.y + height / 2
        };
    },

    separation(playerBox, obstacleBox) {
        const overlapX1 = playerBox.right - obstacleBox.left;
        const overlapX2 = obstacleBox.right - playerBox.left;
        const overlapY1 = playerBox.bottom - obstacleBox.top;
        const overlapY2 = obstacleBox.bottom - playerBox.top;

        if (overlapX1 <= 0 || overlapX2 <= 0 || overlapY1 <= 0 || overlapY2 <= 0) {
            return null;
        }

        const overlapX = Math.min(overlapX1, overlapX2);
        const overlapY = Math.min(overlapY1, overlapY2);

        const obstacleWidth = obstacleBox.right - obstacleBox.left;
        const obstacleHeight = obstacleBox.bottom - obstacleBox.top;

        const coversBody =
            obstacleBox.top <= playerBox.top + 1 &&
            obstacleBox.bottom >= playerBox.bottom - 1;

        const pillar = coversBody && obstacleHeight >= obstacleWidth;
        const axis = pillar || overlapX < overlapY ? "x" : "y";

        if (axis === "x") {
            return {
                axis,
                pen: overlapX,
                push: overlapX1 < overlapX2 ? -overlapX1 : overlapX2
            };
        }

        return {
            axis,
            pen: overlapY,
            push: overlapY1 < overlapY2 ? -overlapY1 : overlapY2
        };
    },

    resolveOverlapPass(player, obstacles, boxes, trackStandingBox) {
        let landed = false;
        let standingBox = null;
        let support = null;

        const sign = this.gravitySign();
        const cached = this.cacheBounds(obstacles);

        for (let iteration = 0; iteration < this.maxCollisionIterations; iteration++) {
            const playerBox = this.actorBox(player);

            let deepestObstacle = null;
            let deepestTilted = false;
            let minOverlap = Infinity;
            let pushDirectionX = 0;
            let pushDirectionY = 0;

            for (let i = 0; i < this.boundCount; i++) {
                const obstacleBox = cached[i];
                const obstacle = obstacleBox.inst;

                if (!obstacle) continue;

                const shaped = !!obstacleBox.shaped;
                const hit = shaped
                    ? this.polyHit(playerBox, obstacleBox)
                    : obstacleBox.tilted
                        ? this.orientedHit(playerBox, obstacleBox)
                        : this.separation(playerBox, obstacleBox);

                if (!hit || hit.pen >= minOverlap) continue;

                minOverlap = hit.pen;
                deepestObstacle = obstacle;
                deepestTilted = !!obstacleBox.tilted || shaped;

                if (obstacleBox.tilted || shaped) {
                    pushDirectionX = hit.pushX;
                    pushDirectionY = hit.pushY;
                } else {
                    pushDirectionX = hit.axis === "x" ? hit.push : 0;
                    pushDirectionY = hit.axis === "y" ? hit.push : 0;
                }
            }

            if (!deepestObstacle) break;

            if (deepestTilted) {
                this.add(player, "x", pushDirectionX);
                this.add(player, "y", pushDirectionY);

                const length = Math.hypot(pushDirectionX, pushDirectionY) || 1;
                const normalX = pushDirectionX / length;
                const normalY = pushDirectionY / length;
                const into = this.velocityX * normalX + this.velocityY * normalY;

                if (into < 0) {
                    this.velocityX -= into * normalX;
                    this.velocityY -= into * normalY;
                }

                if (normalY * sign < -0.45) {
                    landed = true;
                    support = deepestObstacle;

                    if (this.velocityY * sign > 0) this.velocityY = 0;

                    const pushing = this.keys.has("keya") ||
                        this.keys.has("arrowleft") ||
                        this.keys.has("keyd") ||
                        this.keys.has("arrowright");

                    if (!pushing) {
                        const tangentX = -normalY;
                        const tangentY = normalX;
                        const along = this.velocityX * tangentX + this.velocityY * tangentY;

                        this.velocityX -= along * tangentX;
                        this.velocityY -= along * tangentY;
                    }

                    if (trackStandingBox) {
                        if (boxes.includes(deepestObstacle)) {
                            standingBox = deepestObstacle;

                            if (globalThis.BoxManager &&
                                typeof globalThis.BoxManager.enableOrDisableDragging === "function") {
                                globalThis.BoxManager.enableOrDisableDragging(deepestObstacle, false);
                            }
                        } else {
                            standingBox = null;
                        }
                    }
                } else if (normalY * sign > 0.45 && this.velocityY * sign < 0) {
                    this.velocityY = 0;
                }
            } else if (pushDirectionX !== 0) {
                this.add(player, "x", pushDirectionX);

                // A box that was successfully shoved this frame must not act
                // like a wall: zeroing the speed here makes the player stop and
                // re-accelerate on every frame of a push (visible stuttering).
                const pushed = globalThis.GravityManager?.pushedBoxes;
                if (!pushed || !pushed.has(deepestObstacle)) {
                    this.velocityX = 0;
                }
            }

            if (!deepestTilted && pushDirectionY !== 0) {
                this.add(player, "y", pushDirectionY);

                if (pushDirectionY * sign < 0) {
                    landed = true;
                    support = deepestObstacle;
                    this.velocityY = 0;

                    if (trackStandingBox) {
                        if (boxes.includes(deepestObstacle)) {
                            standingBox = deepestObstacle;

                            if (globalThis.BoxManager &&
                                typeof globalThis.BoxManager.enableOrDisableDragging === "function") {
                                globalThis.BoxManager.enableOrDisableDragging(deepestObstacle, false);
                            }
                        } else {
                            standingBox = null;
                        }
                    }
                } else if (this.velocityY * sign < 0) {
                    this.velocityY = 0;
                }
            }
        }

        return { landed, standingBox, support };
    },

    resolveCollisions(player, grounds, boxes, solids) {
        this.onGround = false;
        this.support = null;

        if (!this.crushed && globalThis.CrushManager?.isCrushed(player, grounds, boxes)) {
            this.crushed = true;
            this.velocityX = 0;
            this.velocityY = 0;
            return;
        }

        let currentStandingBox = null;

        const solidResult = this.resolveOverlapPass(player, solids, boxes, true);

        if (solidResult.landed) {
            this.onGround = true;
            this.support = solidResult.support;
            currentStandingBox = solidResult.standingBox;
        }

        const groundResult = this.resolveOverlapPass(player, grounds, boxes, false);

        if (groundResult.landed) {
            this.onGround = true;
            this.support = groundResult.support;
            currentStandingBox = null;
        }

        if (this.lastStandingBox && this.lastStandingBox !== currentStandingBox) {
            if (globalThis.BoxManager &&
                typeof globalThis.BoxManager.lockAfterJump === "function") {
                globalThis.BoxManager.lockAfterJump(this.lastStandingBox);
            }
        }

        this.lastStandingBox = currentStandingBox;
    },

    canBeDragged(inst) {
        const behaviors = inst?.behaviors;

        if (!behaviors) return false;

        const behavior = behaviors["Перетаскивание"] || behaviors["DragDrop"];

        if (!behavior) return false;
        if (behavior.isEnabled === false || behavior.enabled === false) return false;

        return true;
    },

    wantsRunSound() {
        return this.onGround && (
            this.keys.has("keya") ||
            this.keys.has("arrowleft") ||
            this.keys.has("keyd") ||
            this.keys.has("arrowright")
        );
    },

    pose(player, name) {
        if (!player || player.destroyed || player.isDestroyed) return;
        try {
            if (player.animationName === name) return;
            if (typeof player.setAnimation === "function") player.setAnimation(name, "beginning");
            else player.animationName = name;
        } catch (error) {}
    },

    add(inst, axis, delta) {
        if (!inst || !delta) return;
        try { inst[axis] += delta; } catch (error) {}
    },

    rect(inst) {
        if (!inst || inst.destroyed || inst.isDestroyed) return null;
        try {
            const box = inst.getBoundingBox();
            if (box) return box;
        } catch (error) {}
        const width = Math.abs(inst.width || 0);
        const height = Math.abs(inst.height || 0);
        if (width < 1 || height < 1) return null;
        const originX = typeof inst.originX === "number" ? inst.originX : 0.5;
        const originY = typeof inst.originY === "number" ? inst.originY : 0.5;
        return {
            left: inst.x - width * originX,
            right: inst.x + width * (1 - originX),
            top: inst.y - height * originY,
            bottom: inst.y + height * (1 - originY)
        };
    },

    face(player, sign) {
        if (!player || !sign || player.destroyed || player.isDestroyed) return;
        const width = player.width || 0;
        if (!width) return;
        const next = Math.abs(width) * sign;
        if (width === next) return;
        try { player.width = next; } catch (error) {}
    },

    animate(player) {
        if (!player) return;
        if (globalThis.TransitionManager?.active || globalThis.TransitionManager?.entryActive) return;
        if (globalThis.IntroManager?.playing) return;

        let sign = 0;
        if (this.velocityX > 30) sign = 1;
        else if (this.velocityX < -30) sign = -1;
        else if (this.keys.has("keya") || this.keys.has("arrowleft")) sign = -1;
        else if (this.keys.has("keyd") || this.keys.has("arrowright")) sign = 1;

        if (sign) this.facing = sign;
        const turned = Math.cos(player.angle || 0) < 0;
        this.face(player, turned ? -this.facing : this.facing);

        const running = Math.abs(this.velocityX) > 40;
        this.pose(player, running ? "run" : "Animation 1");
    },

    setRunSound(playing) {
        if (playing === this.runPlaying) return;

        this.runPlaying = playing;

        const sound = globalThis.SoundManager;

        if (!sound) return;

        if (playing) sound.play("run", { loop: true });
        else sound.stop("run");
    },

    blocked() {
        if (globalThis.GameOverManager?.active) return true;

        const gravity = globalThis.GravityManager;

        return !!(
            gravity?.freezePlayer &&
            gravity.layoutName === this.runtime?.layout?.name
        );
    },

    update(player, grounds, boxes, deltaTime) {
        if (this.crushed || this.blocked()) {
            this.velocityX = 0;
            this.velocityY = 0;
            this.setRunSound(false);
            if (this.crushed || globalThis.GameOverManager?.active) {
                try { if (player) player.animationSpeed = 0; } catch (error) {}
                try { player?.stopAnimation?.(); } catch (error) {}
            } else {
                this.animate(player);
            }

            return {
                jumpedFromBox: false,
                onGround: false,
                crushed: this.crushed
            };
        }

        const dt = Math.min(deltaTime, 0.1);
        const wasOnGround = this.onGround;
        const fallSpeed = this.velocityY;

        const solidObstacles = this.fill(grounds, boxes);

        const movementX = this.updateHorizontalVelocity(dt);

        globalThis.GravityManager?.shoveBoxes(player, movementX);

        this.add(player, "x", movementX);

        const jumpedFromBox = this.handleJump(player, boxes, solidObstacles, dt);

        this.velocityY += this.gravity * this.gravitySign() * dt;
        this.add(player, "y", this.velocityY * dt);

        this.resolveCollisions(player, grounds, boxes, solidObstacles);

        if (!this.crushed && !wasOnGround && this.onGround && Math.abs(fallSpeed) > 260) {
            globalThis.EffectManager?.land(this.runtime, player);
        }

        const running = !this.crushed && this.wantsRunSound();

        this.setRunSound(running);

        if (running) {
            this.stepTimer -= dt;

            if (this.stepTimer <= 0) {
                this.stepTimer = 0.16;
                globalThis.EffectManager?.step(this.runtime, player);
            }
        }

        if (!this.crushed && !this.onGround && Math.abs(this.velocityY) > 140) {
            this.trailTimer -= dt;

            if (this.trailTimer <= 0) {
                this.trailTimer = 0.05;
                globalThis.EffectManager?.trail(this.runtime, player);
            }
        }

        if (this.onGround && globalThis.SpikeManager?.isTimer && !globalThis.SpikeManager.isSpike(this.support)) {
            globalThis.SpikeManager.timer = globalThis.SpikeManager.duration || 1.0;
        }

        this.animate(player);

        return {
            jumpedFromBox,
            onGround: this.onGround,
            crushed: this.crushed
        };
    }
};
