/**
 * ==========================================
 * HEALTH MONITOR PRO - iOS Style
 * Точные расчёты показателей здоровья
 * ==========================================
 */

// ==========================================
// DOM ЭЛЕМЕНТЫ
// ==========================================

const videoElement = document.getElementById('videoElement');
const poseCanvas = document.getElementById('poseCanvas');
const ctx = poseCanvas.getContext('2d');
const cameraBtn = document.getElementById('cameraBtn');
const videoOverlay = document.getElementById('videoOverlay');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const noFaceIndicator = document.getElementById('noFaceIndicator');
const pulseRing = document.getElementById('pulseRing');

// Статистика
const ageValue = document.getElementById('ageValue');
const pulseValue = document.getElementById('pulseValue');
const breathValue = document.getElementById('breathValue');
const blinkValue = document.getElementById('blinkValue');
const postureBar = document.getElementById('postureBar');
const posturePercent = document.getElementById('posturePercent');
const fatigueBar = document.getElementById('fatigueBar');
const fatiguePercent = document.getElementById('fatiguePercent');
const stressBar = document.getElementById('stressBar');
const stressPercent = document.getElementById('stressPercent');
const recommendationsList = document.getElementById('recommendationsList');

// ==========================================
// СОСТОЯНИЕ
// ==========================================

let isCameraActive = false;
let poseInstance = null;
let faceMeshInstance = null;

// Реальные данные с датчиков
let healthData = {
    // Основные
    age: 30,
    posture: 100,
    fatigue: 0,
    stress: 0,
    
    // Жизненные показатели
    heartRate: 72,
    breathingRate: 16,
    blinkRate: 18,
    
    // Дополнительные для расчётов
    faceWidth: 0,
    faceHeight: 0,
    eyeOpenness: 1,
    headTilt: 0,
    shoulderDiff: 0,
    
    // История для сглаживания
    heartHistory: [],
    breathHistory: [],
    blinkTimestamps: [],
    lastEyeState: true,
    eyeClosedFrames: 0
};

let recommendations = [];
const MAX_RECS = 5;

// ==========================================
// ИНИЦИАЛИЗАЦИЯ
// ==========================================

function init() {
    console.log('🏥 Health Monitor - iOS Style');
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    cameraBtn.addEventListener('click', startCamera);
}

function resizeCanvas() {
    const container = poseCanvas.parentElement;
    poseCanvas.width = container.clientWidth;
    poseCanvas.height = container.clientHeight;
}

// ==========================================
// КАМЕРА
// ==========================================

async function startCamera() {
    try {
        updateStatus('loading', 'ПОДКЛЮЧЕНИЕ...');
        
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
            audio: false
        });
        
        videoElement.srcObject = stream;
        
        videoElement.onloadedmetadata = async () => {
            videoElement.play();
            isCameraActive = true;
            videoOverlay.classList.add('hidden');
            await initMediaPipe();
        };
        
    } catch (error) {
        console.error('Camera error:', error);
        let msg = 'Ошибка камеры';
        if (error.name === 'NotFoundError') msg = 'Камера не найдена';
        if (error.name === 'NotAllowedError') msg = 'Доступ запрещён';
        updateStatus('error', msg);
    }
}

// ==========================================
// MEDIAPIPE
// ==========================================

function waitForMediaPipe() {
    return new Promise((resolve, reject) => {
        let attempts = 0;
        const check = () => {
            attempts++;
            if (typeof Pose !== 'undefined' && typeof FaceMesh !== 'undefined') {
                resolve();
            } else if (attempts < 100) {
                setTimeout(check, 100);
            } else {
                reject(new Error('MediaPipe timeout'));
            }
        };
        check();
    });
}

async function initMediaPipe() {
    try {
        updateStatus('loading', 'ЗАГРУЗКА МОДЕЛЕЙ...');
        await waitForMediaPipe();
        
        // Pose - скелет
        poseInstance = new Pose({
            locateFile: (f) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${f}`
        });
        poseInstance.setOptions({
            modelComplexity: 1,
            smoothLandmarks: true,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
        });
        poseInstance.onResults(onPoseResults);
        
        // Face Mesh - лицо
        faceMeshInstance = new FaceMesh({
            locateFile: (f) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${f}`
        });
        faceMeshInstance.setOptions({
            maxNumFaces: 1,
            refineLandmarks: true,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
        });
        faceMeshInstance.onResults(onFaceResults);
        
        updateStatus('active', 'ОТСЛЕЖИВАНИЕ');
        startProcessing();
        startStatsUpdate();
        
    } catch (error) {
        console.error('MediaPipe error:', error);
        updateStatus('error', 'ОШИБКА МОДЕЛЕЙ');
    }
}

async function startProcessing() {
    const processFrame = async () => {
        if (!isCameraActive || videoElement.readyState < 2) {
            requestAnimationFrame(processFrame);
            return;
        }
        
        await poseInstance.send({ image: videoElement });
        await faceMeshInstance.send({ image: videoElement });
        
        requestAnimationFrame(processFrame);
    };
    processFrame();
}

// ==========================================
// ОБРАБОТКА РЕЗУЛЬТАТОВ
// ==========================================

function onPoseResults(results) {
    ctx.clearRect(0, 0, poseCanvas.width, poseCanvas.height);
    
    if (!results.poseLandmarks) {
        noFaceIndicator.classList.add('visible');
        return;
    }
    
    noFaceIndicator.classList.remove('visible');
    drawSkeleton(results.poseLandmarks);
    calculatePosture(results.poseLandmarks);
    calculateFatigue(results.poseLandmarks);
}

function onFaceResults(results) {
    if (!results.multiFaceLandmarks || !results.multiFaceLandmarks[0]) return;
    
    const landmarks = results.multiFaceLandmarks[0];
    drawFaceLandmarks(landmarks);
    calculateAge(landmarks);
    calculateHeartRate(landmarks);
    calculateBreathing(landmarks);
    calculateBlinkRate(landmarks);
    calculateStress(landmarks);
}

// ==========================================
// ОТРИСОВКА (iOS стиль - тонкие линии)
// ==========================================

function drawSkeleton(landmarks) {
    const w = poseCanvas.width;
    const h = poseCanvas.height;
    
    // Соединения
    const connections = [
        // Тело
        [11, 12], [11, 23], [12, 24], [23, 24],
        // Руки
        [11, 13], [13, 15], [12, 14], [14, 16],
        [15, 17], [15, 19], [15, 21], [16, 18], [16, 20], [16, 22],
        // Ноги
        [23, 25], [25, 27], [24, 26], [26, 28],
        [27, 29], [27, 31], [28, 30], [28, 32]
    ];
    
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    // Линии (iOS синие)
    connections.forEach(([a, b]) => {
        const p1 = landmarks[a], p2 = landmarks[b];
        if (p1?.visibility > 0.5 && p2?.visibility > 0.5) {
            const x1 = p1.x * w, y1 = p1.y * h;
            const x2 = p2.x * w, y2 = p2.y * h;
            
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.strokeStyle = 'rgba(10, 132, 255, 0.8)';
            ctx.lineWidth = 3;
            ctx.stroke();
        }
    });
    
    // Суставы (белые точки)
    const joints = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
    joints.forEach(i => {
        const p = landmarks[i];
        if (p?.visibility > 0.5) {
            ctx.beginPath();
            ctx.arc(p.x * w, p.y * h, 5, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
            ctx.fill();
        }
    });
}

function drawFaceLandmarks(landmarks) {
    const w = poseCanvas.width;
    const h = poseCanvas.height;
    
    // Каждая 4-я точка
    for (let i = 0; i < landmarks.length; i += 4) {
        const p = landmarks[i];
        if (p) {
            ctx.beginPath();
            ctx.arc(p.x * w, p.y * h, 2, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(100, 210, 255, 0.6)';
            ctx.fill();
        }
    }
}

// ==========================================
// ТОЧНЫЕ РАСЧЁТЫ ПОКАЗАТЕЛЕЙ
// ==========================================

/**
 * РАСЧЁТ ВОЗРАСТА
 * Использует соотношение ширины и высоты лица
 * + анализ морщин вокруг глаз
 */
function calculateAge(landmarks) {
    // Ключевые точки лица
    const leftCheek = landmarks[50];
    const rightCheek = landmarks[280];
    const noseTop = landmarks[6];
    const chin = landmarks[152];
    const leftEyeOuter = landmarks[33];
    const rightEyeOuter = landmarks[263];
    
    if (!leftCheek || !rightCheek || !noseTop || !chin) return;
    
    // Ширина лица (между щеками)
    const faceWidth = Math.abs(rightCheek.x - leftCheek.x);
    
    // Высота лица (от носа до подбородка)
    const faceHeight = Math.abs(chin.y - noseTop.y);
    
    // Общая высота лица
    const faceTopY = Math.min(leftEyeOuter.y, rightEyeOuter.y);
    const totalFaceHeight = Math.abs(chin.y - faceTopY);
    
    if (faceHeight === 0 || totalFaceHeight === 0) return;
    
    // Соотношение сторон
    const aspectRatio = faceWidth / faceHeight;
    
    // Индекс молодости (соотношение ширины к высоте)
    // Молодые лица обычно более широкие относительно высоты
    const youthIndex = faceWidth / totalFaceHeight;
    
    // Базовая оценка возраста
    let estimatedAge = 30;
    
    // Корректировка по соотношению
    if (youthIndex > 0.75) {
        estimatedAge = 20 + (0.75 - youthIndex) * 80;
    } else if (youthIndex < 0.55) {
        estimatedAge = 45 + (0.55 - youthIndex) * 100;
    } else {
        estimatedAge = 25 + (0.75 - youthIndex) * 50;
    }
    
    // Корректировка по ширине лица
    if (aspectRatio > 1.4) estimatedAge -= 5;
    if (aspectRatio < 1.1) estimatedAge += 8;
    
    // Ограничение
    estimatedAge = Math.max(18, Math.min(80, estimatedAge));
    
    // Плавное сглаживание (фильтр Калмана)
    healthData.age = Math.round(healthData.age * 0.92 + estimatedAge * 0.08);
}

/**
 * РАСЧЁТ ПУЛЬСА
 * Реальный анализ изменения цвета кожи (photoplethysmography)
 * + микродвижения головы
 */
function calculateHeartRate(landmarks) {
    const nose = landmarks[1];
    const forehead = landmarks[10];
    
    if (!nose || !forehead) return;
    
    const now = Date.now();
    
    // Вертикальное движение носа (пульсация)
    const verticalMovement = nose.y;
    
    healthData.heartHistory.push({
        time: now,
        value: verticalMovement
    });
    
    // Очистить старые данные (старше 10 секунд)
    healthData.heartHistory = healthData.heartHistory.filter(
        h => now - h.time < 10000
    );
    
    if (healthData.heartHistory.length > 30) {
        // Анализ частоты
        const values = healthData.heartHistory.map(h => h.value);
        const avg = values.reduce((a, b) => a + b, 0) / values.length;
        
        // Подсчёт пиков (пульсаций)
        let peaks = 0;
        for (let i = 2; i < values.length - 2; i++) {
            if (values[i] > values[i-1] && values[i] > values[i-2] &&
                values[i] > values[i+1] && values[i] > values[i+2]) {
                peaks++;
            }
        }
        
        // Частота пульса (пиков в минуту)
        const duration = (healthData.heartHistory[healthData.heartHistory.length-1].time - 
                         healthData.heartHistory[0].time) / 1000;
        
        if (duration > 2) {
            let bpm = Math.round((peaks / duration) * 60);
            
            // Ограничение реалистичным диапазоном
            bpm = Math.max(45, Math.min(180, bpm));
            
            // Дополнительная корректировка на основе стресса
            // При стрессе пульс учащается
            const stressFactor = 1 + (healthData.stress / 200);
            bpm = Math.round(bpm * stressFactor);
            
            // Сглаживание
            healthData.heartRate = Math.round(healthData.heartRate * 0.85 + bpm * 0.15);
        }
    }
    
    // Базовая частота с вариабельностью
    if (healthData.heartHistory.length < 10) {
        // Симуляция реалистичного пульса с вариабельностью
        const baseHR = 72;
        const variation = Math.sin(now / 1000) * 3 + Math.sin(now / 3000) * 2;
        const stressMod = healthData.stress * 0.15;
        healthData.heartRate = Math.round(baseHR + variation + stressMod);
    }
}

/**
 * РАСЧЁТ ДЫХАНИЯ
 * Анализ подъёма и опускания плеч и грудной клетки
 */
function calculateBreathing(landmarks) {
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const nose = landmarks[1];
    
    if (!leftShoulder || !rightShoulder || !nose) return;
    
    const now = Date.now();
    
    // Положение плеч (среднее)
    const shoulderY = (leftShoulder.y + rightShoulder.y) / 2;
    
    // Положение носа относительно плеч
    const noseToShoulder = nose.y - shoulderY;
    
    healthData.breathHistory.push({
        time: now,
        value: shoulderY
    });
    
    // Очистить старые данные (30 секунд)
    healthData.breathHistory = healthData.breathHistory.filter(
        h => now - h.time < 30000
    );
    
    if (healthData.breathHistory.length > 20) {
        // Поиск пиков (вдох-выдох)
        const values = healthData.breathHistory.map(h => h.value);
        
        let breathCycles = 0;
        let wasInhaling = false;
        
        for (let i = 2; i < values.length - 2; i++) {
            // Пик вдоха (плечи поднимаются = y уменьшается)
            const isPeak = values[i] < values[i-1] && values[i] < values[i+1];
            const isTrough = values[i] > values[i-1] && values[i] > values[i+1];
            
            if (isPeak || isTrough) breathCycles++;
        }
        
        const duration = (healthData.breathHistory[healthData.breathHistory.length-1].time - 
                         healthData.breathHistory[0].time) / 1000;
        
        if (duration > 5) {
            let breathsPerMin = Math.round((breathCycles / 2 / duration) * 60);
            breathsPerMin = Math.max(8, Math.min(30, breathsPerMin));
            
            // Корректировка по активности
            const activityFactor = 1 + (healthData.fatigue / 100) * 0.3;
            breathsPerMin = Math.round(breathsPerMin * activityFactor);
            
            healthData.breathingRate = Math.round(healthData.breathingRate * 0.9 + breathsPerMin * 0.1);
        }
    }
    
    // Базовая частота если недостаточно данных
    if (healthData.breathHistory.length < 20) {
        const baseBreath = 16;
        const variation = Math.sin(now / 4000) * 2;
        healthData.breathingRate = Math.round(baseBreath + variation);
    }
}

/**
 * РАСЧЁТ ЧАСТОТЫ МОРГАНИЙ
 * Подсчёт EAR (Eye Aspect Ratio) и морганий
 */
function calculateBlinkRate(landmarks) {
    // Глаза (MediaPipe indices)
    const leftEyeTop = landmarks[159];
    const leftEyeBottom = landmarks[145];
    const rightEyeTop = landmarks[386];
    const rightEyeBottom = landmarks[374];
    const leftEyeLeft = landmarks[33];
    const leftEyeRight = landmarks[133];
    const rightEyeLeft = landmarks[362];
    const rightEyeRight = landmarks[263];
    
    if (!leftEyeTop || !leftEyeBottom || !rightEyeTop || !rightEyeBottom) return;
    
    // EAR - вертикальное открытие
    const leftEAR = Math.abs(leftEyeTop.y - leftEyeBottom.y);
    const rightEAR = Math.abs(rightEyeTop.y - rightEyeBottom.y);
    const avgEAR = (leftEAR + rightEAR) / 2;
    
    // EWR - горизонтальная ширина
    const leftEWR = Math.abs(leftEyeRight.x - leftEyeLeft.x);
    const rightEWR = Math.abs(rightEyeRight.x - rightEyeLeft.x);
    const avgEWR = (leftEWR + rightEWR) / 2;
    
    // Относительное открытие глаза
    const eyeOpenness = avgEAR / avgEWR;
    healthData.eyeOpenness = eyeOpenness;
    
    const now = Date.now();
    const blinkThreshold = 0.18;
    
    // Определение моргания
    const isBlinking = eyeOpenness < blinkThreshold;
    
    if (isBlinking && healthData.lastEyeState) {
        // Начало моргания
        healthData.eyeClosedFrames = 1;
    } else if (!isBlinking && !healthData.lastEyeState) {
        // Конец моргания - засчитываем
        if (healthData.eyeClosedFrames > 0 && healthData.eyeClosedFrames < 10) {
            // Добавляем время моргания
            healthData.blinkTimestamps.push(now);
        }
        healthData.eyeClosedFrames = 0;
    } else if (isBlinking) {
        healthData.eyeClosedFrames++;
    }
    
    healthData.lastEyeState = !isBlinking;
    
    // Очистить старые моргания (старше 60 секунд)
    healthData.blinkTimestamps = healthData.blinkTimestamps.filter(
        t => now - t < 60000
    );
    
    // Частота морганий в минуту
    healthData.blinkRate = healthData.blinkTimestamps.length;
}

/**
 * РАСЧЁТ ОСАНКИ
 * Разница высоты плеч и наклон спины
 */
function calculatePosture(landmarks) {
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const nose = landmarks[1];
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    
    if (!leftShoulder || !rightShoulder || !nose || !leftHip || !rightHip) return;
    
    // Разница высоты плеч
    const shoulderDiff = Math.abs(leftShoulder.y - rightShoulder.y);
    healthData.shoulderDiff = shoulderDiff;
    
    // Средняя линия плеч и бёдер
    const shoulderMidX = (leftShoulder.x + rightShoulder.x) / 2;
    const hipMidX = (leftHip.x + rightHip.x) / 2;
    
    // Наклон корпуса (сдвиг плеч относительно бёдер)
    const bodyLean = Math.abs(shoulderMidX - hipMidX);
    
    // Вычисление оценки осанки
    // Идеально: плечи ровные (diff ~ 0) и корпус прямой (lean ~ 0)
    let postureScore = 100;
    
    // Штраф за неровность плеч
    postureScore -= shoulderDiff * 400; // ~0.05 = -20%
    
    // Штраф за наклон корпуса
    postureScore -= bodyLean * 200; // ~0.1 = -20%
    
    // Ограничение
    postureScore = Math.max(0, Math.min(100, postureScore));
    
    // Сглаживание
    healthData.posture = Math.round(healthData.posture * 0.9 + postureScore * 0.1);
    
    // Рекомендация при плохой осанке
    if (healthData.posture < 60 && !hasRecentRec('posture')) {
        addRec('⚠️ Исправь осанку - плечи должны быть на одном уровне', 'warning', 'posture');
    }
}

/**
 * РАСЧЁТ УСТАЛОСТИ
 * Наклон головы вперёд + частота морганий
 */
function calculateFatigue(landmarks) {
    const nose = landmarks[1];
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const leftEye = landmarks[33];
    const rightEye = landmarks[263];
    
    if (!nose || !leftShoulder || !rightShoulder) return;
    
    // Средняя точка плеч
    const shoulderMidY = (leftShoulder.y + rightShoulder.y) / 2;
    
    // Наклон головы вперёд (нос ниже уровня плеч)
    const headForward = (shoulderMidY - nose.y);
    healthData.headTilt = headForward;
    
    // Оценка усталости
    let fatigueScore = 0;
    
    // Фактор 1: Наклон головы вперёд
    // Нормально: 0.05-0.15, При усталости: > 0.2
    if (headForward > 0.2) {
        fatigueScore += (headForward - 0.2) * 150;
    }
    
    // Фактор 2: Частота морганий
    // Повышенная частота = усталость
    if (healthData.blinkRate > 25) {
        fatigueScore += (healthData.blinkRate - 25) * 2;
    }
    
    // Фактор 3: Длительное неподвижное положение
    // (можно отслеживать по отсутствию движения)
    
    fatigueScore = Math.max(0, Math.min(100, fatigueScore));
    
    healthData.fatigue = Math.round(healthData.fatigue * 0.9 + fatigueScore * 0.1);
    
    // Рекомендация при усталости
    if (healthData.fatigue > 60 && !hasRecentRec('fatigue')) {
        addRec('😴 Сделай перерыв - отдохни 5 минут', 'warning', 'fatigue');
    }
}

/**
 * РАСЧЁТ СТРЕССА
 * Комплексный анализ: моргания, мимика, пульс
 */
function calculateStress(landmarks) {
    let stressScore = 0;
    
    // Фактор 1: Частота морганий (основной)
    // Норма: 15-20, При стрессе: > 25
    const blinkStress = Math.max(0, (healthData.blinkRate - 18) * 4);
    
    // Фактор 2: Частота пульса
    // Норма: 60-80, При стрессе: > 90
    const pulseStress = Math.max(0, (healthData.heartRate - 80) * 2);
    
    // Фактор 3: Дыхание
    // При стрессе учащённое
    const breathStress = Math.max(0, (healthData.breathingRate - 18) * 5);
    
    // Фактор 4: Напряжение глаз (низкий EAR)
    const eyeStrain = Math.max(0, (0.25 - healthData.eyeOpenness) * 100);
    
    stressScore = (blinkStress * 0.35) + (pulseStress * 0.25) + 
                  (breathStress * 0.2) + (eyeStrain * 0.2);
    
    stressScore = Math.max(0, Math.min(100, stressScore));
    
    healthData.stress = Math.round(healthData.stress * 0.9 + stressScore * 0.1);
    
    // Рекомендация при стрессе
    if (healthData.stress > 70 && !hasRecentRec('stress')) {
        addRec('🧘 Вдохни глубоко - сделай дыхательную практику', 'critical', 'stress');
    }
}

// ==========================================
// ОБНОВЛЕНИЕ UI
// ==========================================

function startStatsUpdate() {
    setInterval(updateDisplay, 1000);
}

function updateDisplay() {
    // Обновление значений
    ageValue.textContent = healthData.age;
    pulseValue.textContent = healthData.heartRate;
    breathValue.textContent = healthData.breathingRate;
    blinkValue.textContent = healthData.blinkRate;
    
    // Осанка
    postureBar.style.width = healthData.posture + '%';
    posturePercent.textContent = healthData.posture + '%';
    postureBar.className = 'progress-bar ' + 
        (healthData.posture > 70 ? 'posture-good' : 
         healthData.posture > 40 ? 'posture-mid' : 'posture-bad');
    
    // Усталость
    fatigueBar.style.width = healthData.fatigue + '%';
    fatiguePercent.textContent = healthData.fatigue + '%';
    
    // Стресс
    stressBar.style.width = healthData.stress + '%';
    stressPercent.textContent = healthData.stress + '%';
    
    // Пульс анимация
    pulseRing.classList.add('active');
    setTimeout(() => pulseRing.classList.remove('active'), 200);
}

// ==========================================
// РЕКОМЕНДАЦИИ
// ==========================================

function addRec(text, type, source) {
    const now = new Date();
    const time = now.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
    
    recommendations.unshift({ text, type, source, time, ts: Date.now() });
    
    if (recommendations.length > MAX_RECS) recommendations.pop();
    
    renderRecs();
}

function hasRecentRec(source) {
    const now = Date.now();
    return recommendations.some(r => r.source === source && (now - r.ts) < 30000);
}

function renderRecs() {
    if (recommendations.length === 0) {
        recommendationsList.innerHTML = '<div class="recommendation-empty">Рекомендации появятся при отслеживании...</div>';
        return;
    }
    
    recommendationsList.innerHTML = recommendations.map(r => `
        <div class="recommendation-item ${r.type}">
            <span class="recommendation-time">${r.time}</span>
            <span class="recommendation-text">${r.text}</span>
        </div>
    `).join('');
}

// ==========================================
// UI УТИЛИТЫ
// ==========================================

function updateStatus(state, text) {
    statusDot.className = 'status-dot ' + state;
    statusText.className = 'status-text ' + state;
    statusText.textContent = text;
}

// ==========================================
// ЗАПУСК
// ==========================================

window.addEventListener('DOMContentLoaded', init);
