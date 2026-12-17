    (function() {
        'use strict';

        /* 1. SANDBOX-SAFE STORAGE */
        const safeStorage = (function() {
            const mem = {};
            let ok = false;
            try {
                const k = '__gfs_probe__';
                window.localStorage.setItem(k, '1');
                window.localStorage.removeItem(k);
                ok = true;
            } catch (e) {
                ok = false;
            }
            return {
                getItem: function(key) {
                    if (ok) {
                        try { return window.localStorage.getItem(key); } catch (e) {}
                    }
                    return Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : null;
                },
                setItem: function(key, val) {
                    const str = String(val);
                    mem[key] = str;
                    if (ok) {
                        try { window.localStorage.setItem(key, str); } catch (e) {}
                    }
                },
                removeItem: function(key) {
                    delete mem[key];
                    if (ok) {
                        try { window.localStorage.removeItem(key); } catch (e) {}
                    }
                }
            };
        })();

        /* 2. CONSTANTS */
        const STORAGE_KEY = 'gfs_clinical_record_v2';
        const UNDO_KEY = 'gfs_clinical_record_undo_v2';
        const SCHEMA_VERSION = 2;
        const CASEVAC_PRESETS = ['HK01', 'HK02', 'CC02', 'CC03', 'CC04', 'CC05', 'LT06'];
        const NO_SITE_EQUIPMENT = ['Vacuum Mattress'];

        const O2_EQUIPMENT_CONFIG = {
            'Room Air (RA)': { shortLabel: 'RA', flows: [], defaultFlow: '' },
            'Nasal Cannula': { shortLabel: 'NC', flows: ['1 L/min', '2 L/min', '3 L/min', '4 L/min', '5 L/min', '6 L/min'], defaultFlow: '2 L/min' },
            'Non-Rebreathing Mask (NRB)': { shortLabel: 'NRB', flows: ['10 L/min', '11 L/min', '12 L/min', '13 L/min', '14 L/min', '15 L/min'], defaultFlow: '15 L/min' },
            'BVM': { shortLabel: 'BVM', flows: ['15 L/min', '10 L/min', '12 L/min'], defaultFlow: '15 L/min' },
            'Ventilator': { shortLabel: 'Ventilator 100%', flows: ['100%'], defaultFlow: '100%' }
        };

        const ACMO_DRUGS = {
            penthrox: {
                name: 'Penthrox (Methoxyflurane)', shortTitle: 'Penthrox', ref: 'Sec. 10.2', route: 'Inhalation',
                doses: ['3ml (1st dose)', '3ml (2nd dose)'],
                contraindications: [
                    'Altered mental status due to head injury, drug or alcohol',
                    'Unstable BP/pulse (Arrhythmia, Hypotension SBP <90mmHg)',
                    'Respiratory depression',
                    'Allergy to inhalation anesthetics',
                    'Pregnancy or breast feeding'
                ],
                dosageGuide: [
                    'Max. 2 doses per day for adult (3ml per dose)',
                    'Inhalation via inhaler with activated carbon chamber; cover dilutor hole for stronger pain relief'
                ]
            },
            ventolin: {
                name: 'Salbutamol (Ventolin)', shortTitle: 'Salbutamol', ref: 'Sec. 10.3', route: 'Inhalation',
                doses: ['Adult: 4 puffs', 'Child: 2 puffs'],
                contraindications: ['Drug allergy to salbutamol', 'Under 1 year old'],
                dosageGuide: [
                    'No maximum dose',
                    'Frequency: Adult – 4 puffs every 4 min; Child – 2 puffs every 4 min (via LiteAire chamber)'
                ]
            },
            glutose: {
                name: 'Glutose 15', shortTitle: 'Glutose 15', ref: 'Sec. 10.4', route: 'Oral',
                doses: ['1 tube (1st dose)', '1 tube (2nd dose)'],
                contraindications: ['Unconscious person', 'Unable to swallow', 'Children under 2 years old'],
                dosageGuide: [
                    'Max. 2 tubes (Oral)',
                    'Re-assess H\'stix; if reading remains below 4 mmol/L, administer 2nd dose'
                ]
            },
            ors: {
                name: 'Oral Electrolyte (ORS)', shortTitle: 'Oral Electrolyte', ref: 'Sec. 10.5', route: 'Oral',
                doses: ['1 sachet in ≥240ml water'],
                contraindications: ['Unconscious person', 'Unable to swallow'],
                dosageGuide: [
                    'Max. 4 sachets for adult; max. 3 sachets for child',
                    'Dissolve 1 sachet in at least 240ml drinking water; consume mixed solution within 24 hours'
                ]
            },
            jext: {
                name: 'Jext® Pen (Adrenaline 300 mcg)', shortTitle: 'Jext® Pen', ref: 'Sec. 10.6', route: 'Intramuscular (IM)',
                doses: ['300 mcg (1st dose)', '300 mcg (2nd dose)'],
                contraindications: ['Do not use if the patient\'s weight under 30kg'],
                dosageGuide: [
                    'Max. 2 doses (300 mcg per dose, IM into outer thigh at approx. 90°)',
                    'Hold injector in place for 10s, then massage injection area for 10s'
                ]
            },
            ns: {
                name: 'Normal Saline (0.9% NaCl)', shortTitle: 'Normal Saline', ref: 'Sec. 10.7', route: 'Intravenous (IV)',
                doses: ['500ml over 30 mins', '500ml full rate (1st dose)', '500ml full rate (2nd dose)'],
                contraindications: [
                    'Extremities with severe oedema, burns, or damage',
                    'Severe skin infection',
                    'Note: ONLY dorsal side of hands permitted; remove tourniquet'
                ],
                dosageGuide: [
                    'Dehydration: 500ml over 30 mins',
                    'Shock: 500ml full rate (1st dose) / 500ml full rate (2nd dose) — max. 500ml × 2',
                    'Maintenance: Keep Vein Open (KVO)'
                ]
            },
            hb: {
                name: 'Heparin Block (HB)', shortTitle: 'Heparin Block', ref: 'Sec. 10.7', route: 'Intravenous (IV)',
                doses: ['Set HB only (Medication access)'],
                contraindications: [
                    'Extremities with severe oedema, burns, or damage',
                    'Severe skin infection',
                    'Note: ONLY dorsal side of hands permitted; remove tourniquet'
                ],
                dosageGuide: ['Set Heparin Block only for IV medication access (no fluid infusion)']
            }
        };

        const ANATOMICAL_ZONES = [
            { id: 'Head', d: 'M 75 23 C 75 15, 81 12, 90 12 C 99 12, 105 15, 105 23 Z' },
            { id: 'Face', d: 'M 75 24 L 105 24 L 103 37 C 101 44, 96 47, 90 47 C 84 47, 79 44, 77 37 Z' },
            { id: 'Neck', d: 'M 83 47 L 97 47 L 99 58 L 81 58 Z' },
            { id: 'Right Shoulder', d: 'M 80 58 L 65 61 C 57 62, 52 67, 49 74 L 62 77 L 68 68 L 80 65 Z' },
            { id: 'Left Shoulder', d: 'M 100 58 L 115 61 C 123 62, 128 67, 131 74 L 118 77 L 112 68 L 100 65 Z' },
            { id: 'Chest', d: 'M 68 65 L 112 65 L 110 107 L 70 107 Z' },
            { id: 'Abdomen', d: 'M 70 108 L 110 108 L 108 142 L 72 142 Z' },
            { id: 'Pelvis', d: 'M 72 143 L 108 143 L 112 165 L 94 170 L 86 170 L 68 165 Z' },
            { id: 'Right Upper Arm', d: 'M 49 76 L 62 79 L 56 108 L 44 107 Z' },
            { id: 'Right Elbow', d: 'M 44 109 L 56 110 L 54 121 L 42 120 Z', joint: true },
            { id: 'Right Forearm', d: 'M 42 122 L 54 123 L 48 150 L 38 149 Z' },
            { id: 'Right Wrist', d: 'M 38 151 L 48 152 L 47 161 L 37 160 Z', joint: true },
            { id: 'Right Hand', d: 'M 37 162 L 47 163 L 49 171 L 45 182 L 38 182 L 34 172 Z' },
            { id: 'Left Upper Arm', d: 'M 131 76 L 118 79 L 124 108 L 136 107 Z' },
            { id: 'Left Elbow', d: 'M 136 109 L 124 110 L 126 121 L 138 120 Z', joint: true },
            { id: 'Left Forearm', d: 'M 138 122 L 126 123 L 132 150 L 142 149 Z' },
            { id: 'Left Wrist', d: 'M 142 151 L 132 152 L 133 161 L 143 160 Z', joint: true },
            { id: 'Left Hand', d: 'M 143 162 L 133 163 L 131 171 L 135 182 L 142 182 L 146 172 Z' },
            { id: 'Right Thigh', d: 'M 68 166 L 88 171 L 86 218 L 71 218 Z' },
            { id: 'Right Knee', d: 'M 71 220 L 86 220 L 85 235 L 72 235 Z', joint: true },
            { id: 'Right Lower Leg', d: 'M 72 237 L 85 237 L 83 281 L 74 281 Z' },
            { id: 'Right Ankle', d: 'M 74 283 L 83 283 L 83 295 L 74 295 Z', joint: true },
            { id: 'Right Foot', d: 'M 74 297 L 83 297 L 86 306 L 84 310 L 72 310 L 70 306 Z' },
            { id: 'Left Thigh', d: 'M 112 166 L 92 171 L 94 218 L 109 218 Z' },
            { id: 'Left Knee', d: 'M 109 220 L 94 220 L 95 235 L 108 235 Z', joint: true },
            { id: 'Left Lower Leg', d: 'M 108 237 L 95 237 L 97 281 L 106 281 Z' },
            { id: 'Left Ankle', d: 'M 106 283 L 97 283 L 97 295 L 106 295 Z', joint: true },
            { id: 'Left Foot', d: 'M 106 297 L 97 297 L 94 306 L 96 310 L 108 310 L 110 306 Z' },

            { id: 'Head (Posterior)', d: 'M 255 24 C 255 15, 261 12, 270 12 C 279 12, 285 15, 285 24 L 283 37 C 281 44, 276 47, 270 47 C 264 47, 259 44, 257 37 Z' },
            { id: 'Neck (Posterior)', d: 'M 263 47 L 277 47 L 279 58 L 261 58 Z' },
            { id: 'Left Shoulder (Posterior)', d: 'M 260 58 L 245 61 C 237 62, 232 67, 229 74 L 242 77 L 248 68 L 260 65 Z' },
            { id: 'Right Shoulder (Posterior)', d: 'M 280 58 L 295 61 C 303 62, 308 67, 311 74 L 298 77 L 292 68 L 280 65 Z' },
            { id: 'Upper Back', d: 'M 248 65 L 292 65 L 290 107 L 250 107 Z' },
            { id: 'Lower Back', d: 'M 250 108 L 290 108 L 288 142 L 252 142 Z' },
            { id: 'Pelvis / Buttocks', d: 'M 252 143 L 288 143 L 292 165 L 274 170 L 266 170 L 248 165 Z' },
            { id: 'Left Upper Arm (Posterior)', d: 'M 229 76 L 242 79 L 236 108 L 224 107 Z' },
            { id: 'Left Elbow (Posterior)', d: 'M 224 109 L 236 110 L 234 121 L 222 120 Z', joint: true },
            { id: 'Left Forearm (Posterior)', d: 'M 222 122 L 234 123 L 228 150 L 218 149 Z' },
            { id: 'Left Wrist (Posterior)', d: 'M 218 151 L 228 152 L 227 161 L 217 160 Z', joint: true },
            { id: 'Left Hand (Posterior)', d: 'M 217 162 L 227 163 L 229 171 L 225 182 L 218 182 L 214 172 Z' },
            { id: 'Right Upper Arm (Posterior)', d: 'M 311 76 L 298 79 L 304 108 L 316 107 Z' },
            { id: 'Right Elbow (Posterior)', d: 'M 316 109 L 304 110 L 306 121 L 318 120 Z', joint: true },
            { id: 'Right Forearm (Posterior)', d: 'M 318 122 L 306 123 L 312 150 L 322 149 Z' },
            { id: 'Right Wrist (Posterior)', d: 'M 322 151 L 312 152 L 313 161 L 323 160 Z', joint: true },
            { id: 'Right Hand (Posterior)', d: 'M 323 162 L 313 163 L 311 171 L 315 182 L 322 182 L 326 172 Z' },
            { id: 'Left Thigh (Posterior)', d: 'M 248 166 L 268 171 L 266 218 L 251 218 Z' },
            { id: 'Left Knee (Posterior)', d: 'M 251 220 L 266 220 L 265 235 L 252 235 Z', joint: true },
            { id: 'Left Lower Leg (Posterior)', d: 'M 252 237 L 265 237 L 263 281 L 254 281 Z' },
            { id: 'Left Ankle (Posterior)', d: 'M 254 283 L 263 283 L 263 295 L 254 295 Z', joint: true },
            { id: 'Left Foot (Posterior)', d: 'M 254 297 L 263 297 L 266 306 L 264 310 L 252 310 L 250 306 Z' },
            { id: 'Right Thigh (Posterior)', d: 'M 292 166 L 272 171 L 274 218 L 289 218 Z' },
            { id: 'Right Knee (Posterior)', d: 'M 289 220 L 274 220 L 275 235 L 288 235 Z', joint: true },
            { id: 'Right Lower Leg (Posterior)', d: 'M 288 237 L 275 237 L 277 281 L 286 281 Z' },
            { id: 'Right Ankle (Posterior)', d: 'M 286 283 L 277 283 L 277 295 L 286 295 Z', joint: true },
            { id: 'Right Foot (Posterior)', d: 'M 286 297 L 277 297 L 274 306 L 276 310 L 288 310 L 290 306 Z' }
        ];

        function createDefaultPersistedState() {
            return {
                schemaVersion: SCHEMA_VERSION,
                calloutTime: '', missionType: 'CASEVAC', casevacCategory: '', sarNature: '',
                isOtherLocation: false, calloutLocation: '', patientContactTime: '', patientOnboardTime: '', patientHandoverTime: '', handoverParty: '', handoverAmbulanceNo: '', handoverHospital: '',
                patientSex: '', patientAge: '', allergyStatus: '', chiefComplaint: '', caseSummary: '',
                rowsData: [], blsOpen: false,
                assessmentPanelOpen: false, traumaPanelOpen: false, medicalPanelOpen: false,
                assessmentItems: [], injuryItems: [], traumaItems: [], drugItems: []
            };
        }

        function mergeStateWithDefaults(raw) {
            const def = createDefaultPersistedState();
            if (!raw || typeof raw !== 'object') return def;
            return {
                schemaVersion: SCHEMA_VERSION,
                calloutTime: typeof raw.calloutTime === 'string' ? raw.calloutTime : '',
                missionType: raw.missionType === 'SAR' ? 'SAR' : 'CASEVAC',
                casevacCategory: ['A+', 'A', 'B'].includes(raw.casevacCategory) ? raw.casevacCategory : '',
                sarNature: ['PIW', 'MT. RESCUE', 'MEDEVAC'].includes(raw.sarNature) ? raw.sarNature : '',
                isOtherLocation: Boolean(raw.isOtherLocation),
                calloutLocation: typeof raw.calloutLocation === 'string' ? raw.calloutLocation : '',
                patientContactTime: typeof raw.patientContactTime === 'string' ? raw.patientContactTime : '',
                patientOnboardTime: typeof raw.patientOnboardTime === 'string' ? raw.patientOnboardTime : '',
                patientHandoverTime: typeof raw.patientHandoverTime === 'string' ? raw.patientHandoverTime : '',
                handoverParty: (raw.handoverParty === 'Ambulance' || raw.handoverParty === 'A&E') ? raw.handoverParty : '',
                handoverAmbulanceNo: typeof raw.handoverAmbulanceNo === 'string' ? raw.handoverAmbulanceNo.replace(/[^0-9]/g, '') : '',
                handoverHospital: (raw.handoverHospital === 'TMH' || raw.handoverHospital === 'PYNEH') ? raw.handoverHospital : '',
                patientSex: (raw.patientSex === 'Male' || raw.patientSex === 'Female') ? raw.patientSex : '',
                patientAge: typeof raw.patientAge === 'string' ? raw.patientAge : '',
                allergyStatus: typeof raw.allergyStatus === 'string' ? raw.allergyStatus : '',
                chiefComplaint: typeof raw.chiefComplaint === 'string' ? raw.chiefComplaint : '',
                caseSummary: typeof raw.caseSummary === 'string' ? raw.caseSummary : '',
                rowsData: Array.isArray(raw.rowsData) ? raw.rowsData : [],
                blsOpen: Boolean(raw.blsOpen || raw.blsPanelOpen),
                assessmentPanelOpen: Boolean(raw.assessmentPanelOpen),
                traumaPanelOpen: Boolean(raw.traumaPanelOpen),
                medicalPanelOpen: Boolean(raw.medicalPanelOpen),
                assessmentItems: Array.isArray(raw.assessmentItems) ? raw.assessmentItems : [],
                injuryItems: Array.isArray(raw.injuryItems) ? raw.injuryItems : [],
                traumaItems: Array.isArray(raw.traumaItems) ? raw.traumaItems : [],
                drugItems: Array.isArray(raw.drugItems) ? raw.drugItems : []
            };
        }

        let state = createDefaultPersistedState();

        const ui = {
            activePartTab: 'part1',
            selectedAvpu: '',
            airwayPatent: '',
            airwayAdjunct: '',
            airwayAdjunctSize: '',
            hbGauge: '',
            hbSite: '',
            gcsOpen: false,
            gcsEye: null,
            gcsVerbal: null,
            gcsMotor: null,
            gcsPickedInSession: { E: false, V: false, M: false },
            pupilLSize: null,
            pupilLReact: '',
            pupilRSize: null,
            pupilRReact: '',
            activeAssessTab: '',
            selectedPainScore: null,
            lopqrstOpen: false,
            lopqrst: { L: [], O: [], P: [], Q: [], R: [], S: [], T: [] },
            moiQuickOpen: false,
            selectedMoiCat: '',
            sampleOpen: false,
            sample: { P: [] },
            editingVitalsIdx: null,
            editingAssessmentIdx: null,
            editingInjuryIdx: null,
            editingEquipIdx: null,
            pulseQual: [],
            breathQual: [],
            perfusionQual: [],
            selectedInjuryZone: '',
            selectedDcaps: [],
            selectedFractureType: '',
            selectedAmputationType: '',
            selectedEquips: [],
            selectedEquipZone: '',
            selectedDrugKey: '',
            editingDrugIdx: null
        };

        let saveDebounceTimer = null;
        let reportDirty = false;
        let reportDebounceTimer = null;
        let reportRafId = null;
        let undoDismissTimer = null;
        let toastTimer = null;
        let lastPngBlobUrl = null;
        let lastPdfBlobUrl = null;
        let lastPngBlob = null;
        let lastPdfBlob = null;
        let lastCapturedHtml = '';
        let lastCapturedCanvas = null;
        let lastQrPayload = '';

        const el = (id) => document.getElementById(id);

        function escapeHtml(str) {
            return String(str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
        }

        function stripDcapPrefix(label) {
            return String(label || '').replace(/^[A-Z]\s*-\s*/i, '').trim();
        }

        function nowHHMM() {
            return new Date().toTimeString().split(' ')[0].substring(0, 5);
        }

        function showToast(msg, isError) {
            const banner = el('toastBanner');
            const text = el('toastText');
            if (!banner || !text) return;
            text.innerText = msg;
            banner.className = isError ? 'toast-banner error' : 'toast-banner';
            banner.classList.remove('hidden');
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => banner.classList.add('hidden'), 3000);
        }


        const MOI_DATA = {
            CASEVAC: [
                { id: 'cardio', label: '🫀 Cardiovascular', items: ['Chest pain', 'ACS', 'Arrhythmia', 'Acute pulmonary oedema', 'Syncope', 'Hypertensive crisis', 'Cardiac arrest'] },
                { id: 'resp',   label: '🫁 Respiratory',    items: ['Shortness of breath', 'Asthma', 'COPD exacerbation', 'Pneumonia', 'Pneumothorax', 'Respiratory failure'] },
                { id: 'neuro',  label: '🧠 Neurological',   items: ['Stroke', 'Seizure', 'Decreased GCS', 'Head injury', 'Concussion', 'Severe headache'] },
                { id: 'gi',     label: '🩺 GI / Abdomen',   items: ['Abdominal pain', 'GI bleeding', 'Severe vomiting', 'Renal colic'] },
                { id: 'trauma', label: '🦴 Trauma / Ortho', items: ['Fall from height', 'Limb fracture', 'Joint dislocation', 'Laceration', 'Road traffic accident', 'Thermal burn'] },
                { id: 'meta',   label: '🌡️ Metabolic / Misc', items: ['Hypoglycaemia', 'Sepsis', 'Anaphylaxis', 'Obstetric emergency', 'Drug overdose'] }
            ],
            SAR: [
                { id: 'sar_msk',   label: '🥾 Skeletal / Trauma', items: ['Ankle sprain', 'Lower limb fracture', 'Upper limb fracture', 'Shoulder dislocation', 'Fall on trail', 'Spinal injury', 'Head injury', 'Laceration'] },
                { id: 'sar_heat',  label: '☀️ Heat / Cold',       items: ['Heat exhaustion', 'Heat stroke', 'Dehydration', 'Heat cramps', 'Hypothermia'] },
                { id: 'sar_water', label: '🌊 Marine / PIW',      items: ['Near-drowning', 'PIW hypothermia', 'Jellyfish sting', 'Decompression illness'] },
                { id: 'sar_med',   label: '🫀 Medical Collapse',  items: ['Exertional chest pain', 'Exertional syncope', 'Hypoglycaemia', 'Exercise-induced asthma', 'Seizure'] },
                { id: 'sar_bite',  label: '🐝 Bites / Stings',    items: ['Snake bite', 'Bee sting', 'Wasp sting', 'Anaphylaxis'] },
                { id: 'sar_lost',  label: '🧭 Exhausted / Lost',  items: ['Physical exhaustion', 'Cliffbound', 'Uninjured hiker'] }
            ]
        };

        function getPediatricParams() {
            const ageInp = el('patientAge');
            const raw = ageInp ? ageInp.value.trim() : (state.patientAge || '').trim();
            if (!raw || isNaN(Number(raw))) return null;
            const age = Number(raw);
            if (age < 0 || age >= 12) return null;
            const weightKg = age === 0 ? 4 : (age + 4) * 2;
            const minSbp = age === 0 ? 60 : (70 + 2 * age);
            let minHr = 80, maxHr = 140, minRr = 15, maxRr = 30;
            if (age === 0) { minHr = 100; maxHr = 160; minRr = 30; maxRr = 60; }
            else if (age <= 2) { minHr = 90; maxHr = 150; minRr = 24; maxRr = 40; }
            else if (age <= 5) { minHr = 80; maxHr = 140; minRr = 22; maxRr = 34; }
            else { minHr = 70; maxHr = 120; minRr = 18; maxRr = 30; }
            return {
                age: age,
                weightKg: weightKg,
                minSbp: minSbp,
                minHr: minHr,
                maxHr: maxHr,
                minRr: minRr,
                maxRr: maxRr,
                bolus10: weightKg * 10,
                bolus20: weightKg * 20,
                defibJ: weightKg * 4
            };
        }

        function updatePediatricBannerUI() {
            const banner = el('pediRefBanner');
            const txt = el('pediRefText');
            const medCard = el('pediMedCard');
            const p = getPediatricParams();
            if (!p) {
                if (banner) banner.classList.add('hidden');
                if (medCard) medCard.classList.add('hidden');
                updateAirwayUI();
                return;
            }
            if (banner && txt) {
                banner.classList.remove('hidden');
                txt.innerHTML = '👶 <strong>Pediatric (' + p.age + 'y)</strong> · Est. Wt: <strong>~' + p.weightKg + ' kg</strong> · Hypotension SBP &lt; <strong>' + p.minSbp + '</strong> · Fluid Bolus: <strong>' + p.bolus10 + '–' + p.bolus20 + ' mL</strong> · Defib: <strong>' + p.defibJ + ' J</strong>';
            }
            if (medCard) {
                medCard.classList.remove('hidden');
                const jextWarn = p.weightKg < 30 ? ' · <span style="color:#fca5a5;font-weight:800;">Jext® contraindicated (&lt;30kg)</span>' : '';
                medCard.innerHTML = '👶 <strong>Pediatric Dosing (' + p.age + 'y, ~' + p.weightKg + ' kg):</strong> NS Bolus <strong>' + p.bolus10 + '–' + p.bolus20 + ' mL</strong> (10–20 mL/kg) · Salbutamol <strong>2 puffs</strong> · ORS max <strong>3 sachets</strong>' + jextWarn;
            }
            updateAirwayUI();
        }

        /* 3. LAZY CDN LOADER */
        let exportLibsPromise = null;

        function loadScriptWithTimeout(url, timeoutMs) {
            return new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = url;
                script.async = true;
                let done = false;
                const timer = setTimeout(() => {
                    if (!done) {
                        done = true;
                        script.remove();
                        reject(new Error('Timeout loading ' + url));
                    }
                }, timeoutMs);
                script.onload = () => {
                    if (!done) {
                        done = true;
                        clearTimeout(timer);
                        resolve();
                    }
                };
                script.onerror = () => {
                    if (!done) {
                        done = true;
                        clearTimeout(timer);
                        script.remove();
                        reject(new Error('Network error loading ' + url));
                    }
                };
                document.head.appendChild(script);
            });
        }

        function ensureExportLibs() {
            if (typeof window.html2canvas === 'function' && window.jspdf && window.jspdf.jsPDF) {
                return Promise.resolve();
            }
            if (exportLibsPromise) return exportLibsPromise;
            const tasks = [];
            if (typeof window.html2canvas !== 'function') {
                tasks.push(loadScriptWithTimeout('./gfs-clinical-assets/vendor/html2canvas.min.js', 6000));
            }
            if (!window.jspdf || !window.jspdf.jsPDF) {
                tasks.push(loadScriptWithTimeout('./gfs-clinical-assets/vendor/jspdf.umd.min.js', 6000));
            }
            exportLibsPromise = Promise.all(tasks).catch((err) => {
                exportLibsPromise = null;
                throw err;
            });
            return exportLibsPromise;
        }

        function scheduleIdlePrewarm() {
            const warm = () => {
                ensureExportLibs().catch(() => {});
            };
            if (typeof window.requestIdleCallback === 'function') {
                window.requestIdleCallback(warm, { timeout: 3500 });
            } else {
                setTimeout(warm, 1800);
            }
        }

        function registerServiceWorker() {
            if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
                navigator.serviceWorker.register('./gfs-clinical-sw.js').catch(() => {});
            }
        }


        const PART_TAB_MAP = {
            part1: { btnId: 'sideTabPart1', secId: 'part1Section' },
            part3: { btnId: 'sideTabPart3', secId: 'part3Section' },
            part4: { btnId: 'sideTabPart4', secId: 'part4Section' },
            part5: { btnId: 'sideTabPart5', secId: 'handoverSection' },
            special: { btnId: 'sideTabSpecial', secId: 'specialSection' }
        };

        function setActivePartTab(tabKey, scrollToSection) {
            if (document.body && document.body.classList.contains('portrait-preview-open')) {
                setPortraitPreviewMode(false);
            }
            const valid = ['part1', 'part3', 'part4', 'part5', 'special', 'all'].includes(tabKey) ? tabKey : 'part1';
            ui.activePartTab = valid;
            const showAll = valid === 'all';

            Object.keys(PART_TAB_MAP).forEach((k) => {
                const info = PART_TAB_MAP[k];
                const isActive = valid === k;
                const btn = el(info.btnId);
                const sec = el(info.secId);
                if (btn) {
                    btn.classList.toggle('active', isActive);
                    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
                }
                if (sec) {
                    sec.classList.toggle('hidden', !showAll && !isActive);
                }
            });

            const allBtn = el('sideTabAll');
            if (allBtn) {
                allBtn.classList.toggle('active', showAll);
                allBtn.setAttribute('aria-selected', showAll ? 'true' : 'false');
            }

            const wg = document.querySelector('.workspace-grid');
            if (wg) {
                wg.scrollTop = 0;
                requestAnimationFrame(() => { wg.scrollTop = 0; });
            }
        }

        function updateSideTabIndicators() {
            const d1 = el('tabDotPart1');
            const d3 = el('tabDotPart3');
            const d4 = el('tabDotPart4');
            const d5 = el('tabDotPart5');
            const dSp = el('tabDotSpecial');

            if (d1) {
                const has1 = Boolean(state.calloutTime || state.calloutLocation || state.patientContactTime || state.patientOnboardTime || state.patientSex || state.patientAge || state.allergyStatus || state.chiefComplaint || state.caseSummary);
                d1.className = 'side-tab-dot' + (has1 ? ' filled' : '');
            }
            if (d3) {
                const hasVitals = state.rowsData.length > 0;
                d3.className = 'side-tab-dot' + (hasVitals ? ' filled' : '');
            }
            if (d4) {
                const has4 = (state.assessmentItems.length + state.injuryItems.length + state.traumaItems.length + state.drugItems.length) > 0;
                d4.className = 'side-tab-dot' + (has4 ? ' filled' : '');
            }
            if (d5) {
                const has5 = Boolean(state.patientHandoverTime || state.handoverParty);
                d5.className = 'side-tab-dot' + (has5 ? ' filled' : '');
            }
            if (dSp) {
                const rep = (window.ArrestMode && typeof window.ArrestMode.getReport === 'function') ? window.ArrestMode.getReport() : null;
                const hasBls = Boolean(rep && Array.isArray(rep.events) && rep.events.length > 0);
                dSp.className = 'side-tab-dot' + (hasBls ? ' bls-alert' : '');
            }
        }


        const THEME_KEY = 'gfs_clinical_theme_v1';

        function applyThemeMode(mode) {
            const isNight = mode === 'night';
            const isDay = !isNight;
            document.documentElement.classList.toggle('day-mode', isDay);
            const btn = el('btnToggleTheme');
            if (btn) {
                btn.setAttribute('aria-pressed', isNight ? 'true' : 'false');
                btn.innerHTML = isDay ? '🌙 Night' : '☀️ Day';
            }
            const statusMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
            if (statusMeta) {
                statusMeta.setAttribute('content', isDay ? 'default' : 'black-translucent');
            }
            const themeMeta = document.querySelector('meta[name="theme-color"]');
            if (themeMeta) {
                themeMeta.setAttribute('content', isDay ? '#f8fafc' : '#0f172a');
            }
        }

        function initThemeMode() {
            let saved = 'day';
            try {
                const v = localStorage.getItem(THEME_KEY);
                if (v === 'night' || v === 'day') saved = v;
            } catch (e) {}
            applyThemeMode(saved);
        }

        function syncAppViewportHeight() {
            const h = (window.visualViewport && window.visualViewport.height)
                ? Math.floor(window.visualViewport.height)
                : window.innerHeight;
            const vt = (window.visualViewport && window.visualViewport.offsetTop)
                ? Math.max(0, Math.floor(window.visualViewport.offsetTop))
                : 0;
            if (h > 0) {
                document.documentElement.style.setProperty('--app-vh', h + 'px');
            }
            document.documentElement.style.setProperty('--app-vt', vt + 'px');
            if (window.scrollY !== 0 || window.scrollX !== 0) {
                window.scrollTo(0, 0);
            }
        }
        syncAppViewportHeight();

        function initIosScrollLock() {
            let touchStartY = 0;
            let touchStartX = 0;
            document.addEventListener('touchstart', (e) => {
                if (e.touches && e.touches.length === 1) {
                    touchStartY = e.touches[0].clientY;
                    touchStartX = e.touches[0].clientX;
                }
            }, { passive: true });

            document.addEventListener('touchmove', (e) => {
                if (!e.touches || e.touches.length !== 1) return;
                const dy = e.touches[0].clientY - touchStartY;
                const dx = e.touches[0].clientX - touchStartX;
                const absDy = Math.abs(dy);
                const absDx = Math.abs(dx);

                let cur = e.target;
                let scrollYEl = null;
                let scrollXEl = null;
                while (cur && cur !== document.body && cur !== document.documentElement) {
                    if (cur.nodeType === 1) {
                        const cs = window.getComputedStyle(cur);
                        if (!scrollYEl && (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && cur.scrollHeight > cur.clientHeight + 1) {
                            scrollYEl = cur;
                        }
                        if (!scrollXEl && (cs.overflowX === 'auto' || cs.overflowX === 'scroll') && cur.scrollWidth > cur.clientWidth + 1) {
                            scrollXEl = cur;
                        }
                        if (scrollYEl) break;
                    }
                    cur = cur.parentNode;
                }

                if (absDx > absDy && scrollXEl) return;
                if (!scrollYEl) {
                    e.preventDefault();
                    return;
                }
                const atTop = scrollYEl.scrollTop <= 0;
                const atBottom = scrollYEl.scrollTop + scrollYEl.clientHeight >= scrollYEl.scrollHeight - 1;
                if ((atTop && dy > 0) || (atBottom && dy < 0)) {
                    e.preventDefault();
                }
            }, { passive: false });

            window.addEventListener('focusout', () => {
                setTimeout(() => {
                    if (window.scrollY !== 0 || window.scrollX !== 0) {
                        window.scrollTo(0, 0);
                    }
                    syncAppViewportHeight();
                }, 80);
            });
        }
        initIosScrollLock();

        function setPortraitPreviewMode(open) {
            const isOpen = Boolean(open);
            document.body.classList.toggle('portrait-preview-open', isOpen);
            const btn = el('btnTogglePreview');
            if (btn) {
                btn.setAttribute('aria-pressed', isOpen ? 'true' : 'false');
                btn.classList.toggle('active', isOpen);
                btn.innerHTML = isOpen ? '📝 Form' : '📄 Preview';
            }
            const wg = document.querySelector('.workspace-grid');
            if (wg) wg.scrollTop = 0;
            if (isOpen) {
                flushReportRender();
                ensureExportLibs().catch(() => {});
            }
        }

        /* 4. PERSISTENCE */
        function syncMetadataInputsToState() {
            state.calloutTime = el('calloutTime').value.trim();
            state.calloutLocation = el('calloutLocation').value.trim();
            state.patientContactTime = el('patientContactTime').value.trim();
            state.patientOnboardTime = el('patientOnboardTime').value.trim();
            state.patientHandoverTime = el('patientHandoverTime').value.trim();
            state.handoverAmbulanceNo = el('ambulanceNumberInput') ? el('ambulanceNumberInput').value.replace(/[^0-9]/g, '') : '';
            state.patientAge = el('patientAge').value.trim();
            state.allergyStatus = el('allergyStatus').value.trim();
            state.chiefComplaint = el('chiefComplaint').value.trim();
            state.caseSummary = el('caseSummary').value.trim();
        }

        function flushSave(showPulse) {
            clearTimeout(saveDebounceTimer);
            syncMetadataInputsToState();
            state.schemaVersion = SCHEMA_VERSION;
            safeStorage.setItem(STORAGE_KEY, JSON.stringify(state));
            const badge = el('autoSaveBadge');
            const txt = el('autoSaveText');
            if (badge && txt) {
                txt.innerText = 'Auto-saved ' + nowHHMM();
                if (showPulse !== false) {
                    badge.classList.add('pulse');
                    clearTimeout(window._pulseT);
                    window._pulseT = setTimeout(() => badge.classList.remove('pulse'), 550);
                }
            }
        }

        function scheduleDebouncedSave() {
            dismissUndoBanner();
            clearTimeout(saveDebounceTimer);
            saveDebounceTimer = setTimeout(() => flushSave(true), 300);
        }

        function hydrateFromStorage() {
            const rawStr = safeStorage.getItem(STORAGE_KEY);
            if (!rawStr) {
                state = createDefaultPersistedState();
                return;
            }
            try {
                state = mergeStateWithDefaults(JSON.parse(rawStr));
            } catch (e) {
                state = createDefaultPersistedState();
            }
        }

        function applyStateToInputs() {
            el('calloutTime').value = state.calloutTime;
            el('calloutLocation').value = state.calloutLocation;
            el('patientContactTime').value = state.patientContactTime;
            el('patientOnboardTime').value = state.patientOnboardTime;
            el('patientHandoverTime').value = state.patientHandoverTime;
            if (el('ambulanceNumberInput')) el('ambulanceNumberInput').value = state.handoverAmbulanceNo || '';
            el('patientAge').value = state.patientAge;
            el('allergyStatus').value = state.allergyStatus;
            el('chiefComplaint').value = state.chiefComplaint;
            el('caseSummary').value = state.caseSummary;

            updateMissionUI();
            updateCategoryUI();
            updateSarNatureUI();
            updateLocationPresetUI();
            updateAllergyPresetUI();
            updateSexUI();
            updateHandoverPartyUI();
            updatePediatricBannerUI();
            renderMoiQuickUI();
            updateBlsPanelUI();
            updateInterventionPanelsUI();
            renderAssessmentMiniList();
            renderInjuryMiniList();
                    updateTraumaEquipUI();
            renderTraumaMiniList();
            renderDrugMiniList();
        }

        function showUndoBanner() {
            const banner = el('undoClearBanner');
            if (!banner) return;
            banner.classList.remove('hidden');
            clearTimeout(undoDismissTimer);
            undoDismissTimer = setTimeout(dismissUndoBanner, 20000);
        }

        function dismissUndoBanner() {
            clearTimeout(undoDismissTimer);
            const banner = el('undoClearBanner');
            if (banner) banner.classList.add('hidden');
            // PDPO hygiene: purge residual patient backup once undo window ends or is dismissed
            safeStorage.removeItem(UNDO_KEY);
            try { window.localStorage.removeItem(UNDO_KEY); } catch (e) {}
        }

        function restoreUndoBackup() {
            const raw = safeStorage.getItem(UNDO_KEY);
            if (!raw) {
                dismissUndoBanner();
                return;
            }
            try {
                state = mergeStateWithDefaults(JSON.parse(raw));
                safeStorage.removeItem(UNDO_KEY);
                dismissUndoBanner();
                applyStateToInputs();
                flushReportRender();
                flushSave(true);
                showToast('Previous record restored');
            } catch (e) {
                showToast('Unable to restore backup', true);
            }
        }

        /* 5. REPORT SCHEDULER */
        function scheduleReportRender() {
            reportDirty = true;
            clearTimeout(reportDebounceTimer);
            reportDebounceTimer = setTimeout(() => {
                if (reportRafId) cancelAnimationFrame(reportRafId);
                reportRafId = requestAnimationFrame(() => {
                    reportRafId = null;
                    if (reportDirty) performReportRender();
                });
            }, 120);
        }

        function flushReportRender() {
            clearTimeout(reportDebounceTimer);
            if (reportRafId) {
                cancelAnimationFrame(reportRafId);
                reportRafId = null;
            }
            performReportRender();
        }

        function performReportRender() {
            reportDirty = false;
            syncMetadataInputsToState();
            renderReportHeaderAndCase();
            renderVitalsTable();
            renderBlsReport();
            renderAssessmentReport();
            renderTraumaReport();
            renderMedicalReport();
            updateSideTabIndicators();
            updateCopyLastVitalsBtn();
        }

        /* 6. BODY SVG */
        function generateAlignedBodySvg(mode, highlightedZones, isReport) {
            const set = new Set(Array.isArray(highlightedZones) ? highlightedZones : (highlightedZones ? [highlightedZones] : []));
            const selClass = mode === 'injury' ? 'selected-injury-part' : 'selected-part';
            const svgClass = isReport ? 'report-body-svg' : 'body-svg';
            const guideClass = isReport ? 'report-guide-line' : 'body-guide-line';
            const rlClass = isReport ? 'report-rl-label' : 'body-rl-label';

            let paths = '<line x1="180" y1="12" x2="180" y2="310" class="' + guideClass + '" />' +
                '<text x="28" y="42" class="' + rlClass + '">R</text>' +
                '<text x="152" y="42" class="' + rlClass + '">L</text>' +
                '<text x="208" y="42" class="' + rlClass + '">L</text>' +
                '<text x="332" y="42" class="' + rlClass + '">R</text>';
            let jointHits = '';
            ANATOMICAL_ZONES.forEach((z) => {
                const isSel = set.has(z.id);
                const jointCls = z.joint ? ' joint-part' : '';
                if (isReport) {
                    paths += '<path d="' + z.d + '" class="report-body-part' + jointCls + (isSel ? ' injured' : '') + '" />';
                } else {
                    paths += '<path d="' + z.d + '" class="body-part' + jointCls + (isSel ? (' ' + selClass) : '') + '" data-zone="' + escapeHtml(z.id) + '" />';
                    if (z.joint) {
                        jointHits += '<path d="' + z.d + '" class="body-joint-hit" data-zone="' + escapeHtml(z.id) + '" />';
                    }
                }
            });
            return '<svg viewBox="0 0 360 320" class="' + svgClass + '" role="img" aria-label="Anatomical Body Diagram">' + paths + jointHits + '</svg>';
        }

        function renderInjuryBodyStage() {
            const stage = el('injuryBodyStage');
            if (stage) stage.innerHTML = generateAlignedBodySvg('injury', ui.selectedInjuryZone, false);
        }

        function renderEquipBodyStage() {
            const stage = el('equipBodyStage');
            if (stage) stage.innerHTML = generateAlignedBodySvg('equip', ui.selectedEquipZone, false);
        }

        /* 7. CLOCK, FORMATTERS, PART 1/2/BLS UI */
        function updateClock() {
            const now = new Date();
            el('liveClock').innerText = now.toTimeString().split(' ')[0].substring(0, 5) + ' HRS';
            el('exportDate').innerText = 'Date: ' + now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        }

        function formatFourDigitTime(raw) {
            const cleaned = raw.replace(/[^0-9:]/g, '');
            const digits = cleaned.replace(/:/g, '');
            if (digits.length === 4 && !cleaned.includes(':')) {
                const hh = Number(digits.slice(0, 2));
                const mm = Number(digits.slice(2, 4));
                if (hh <= 23 && mm <= 59) return digits.slice(0, 2) + ':' + digits.slice(2, 4);
            }
            return cleaned.slice(0, 5);
        }

        function updateMissionUI() {
            const isCasevac = state.missionType === 'CASEVAC';
            el('btnCasevac').className = isCasevac ? 'mission-pill-btn active-casevac' : 'mission-pill-btn';
            el('btnSar').className = !isCasevac ? 'mission-pill-btn active-sar' : 'mission-pill-btn';
            el('casevacCategoryGroup').classList.toggle('hidden', !isCasevac);
            el('sarNatureGroup').classList.toggle('hidden', isCasevac);
            el('casevacPresets').classList.toggle('hidden', !isCasevac);
            renderMoiQuickUI();

            const locWrap = el('calloutLocationWrapper');
            const locInput = el('calloutLocation');
            el('locationLabel').innerText = 'Call-out Location';
            if (isCasevac) {
                locInput.placeholder = 'Enter custom call-out location...';
                locWrap.classList.toggle('hidden', !state.isOtherLocation);
            } else {
                locInput.placeholder = 'Enter SAR location / coordinates...';
                locWrap.classList.remove('hidden');
            }
        }

        function updateCategoryUI() {
            const map = { 'A+': 'btnCatAPlus', 'A': 'btnCatA', 'B': 'btnCatB' };
            Object.keys(map).forEach((k) => {
                el(map[k]).className = state.casevacCategory === k ? 'choice-btn active-priority' : 'choice-btn';
            });
        }

        function updateSarNatureUI() {
            const map = { 'PIW': 'btnNatPiw', 'MT. RESCUE': 'btnNatMt', 'MEDEVAC': 'btnNatMedevac' };
            Object.keys(map).forEach((k) => {
                el(map[k]).className = state.sarNature === k ? 'choice-btn active-priority' : 'choice-btn';
            });
        }

        function updateBlsPanelUI() {
            const btn = el('btnToggleBls');
            const body = el('blsDrawerBody');
            if (btn) btn.className = state.blsOpen ? 'bls-toggle-btn active-bls' : 'bls-toggle-btn';
            if (body) body.classList.toggle('hidden', !state.blsOpen);
        }

        

        function updateLocationPresetUI() {
            const loc = el('calloutLocation').value.trim();
            document.querySelectorAll('#casevacPresets .preset-btn').forEach((btn) => {
                const val = btn.getAttribute('data-val');
                if (!val) {
                    btn.classList.toggle('selected', state.isOtherLocation);
                } else {
                    btn.classList.toggle('selected', !state.isOtherLocation && val === loc);
                }
            });
        }


        function renderMoiQuickUI() {
            const box = el('moiQuickContainer');
            const grid = el('moiSystemGrid');
            const drawer = el('moiConditionDrawer');
            const chips = el('moiConditionChips');
            const titleEl = el('moiSelectedCatTitle');
            const toggleBtn = el('btnToggleMoiQuick');
            if (!box || !grid) return;

            if (toggleBtn) toggleBtn.classList.toggle('selected', ui.moiQuickOpen);
            box.classList.toggle('hidden', !ui.moiQuickOpen);
            if (!ui.moiQuickOpen) return;

            const cats = MOI_DATA[state.missionType] || MOI_DATA.CASEVAC;
            const isSar = state.missionType === 'SAR';
            grid.innerHTML = cats.map((c) => {
                const activeCls = ui.selectedMoiCat === c.id ? (isSar ? ' active-sar-cat' : ' active') : '';
                return '<button type="button" data-action="select-moi-cat" data-val="' + escapeHtml(c.id) + '" class="sys-cat-btn' + activeCls + '">' + escapeHtml(c.label) + '</button>';
            }).join('');

            const activeCat = cats.find((c) => c.id === ui.selectedMoiCat);
            if (!activeCat) {
                drawer.classList.add('hidden');
                return;
            }
            drawer.classList.remove('hidden');
            titleEl.innerText = activeCat.label;
            const curVal = el('chiefComplaint').value;
            chips.innerHTML = activeCat.items.map((item) => {
                const isSel = curVal.toLowerCase().includes(item.toLowerCase());
                return '<button type="button" data-action="toggle-moi-item" data-val="' + escapeHtml(item) + '" class="mini-chip-btn' + (isSel ? ' selected' : '') + '">' + escapeHtml(item) + '</button>';
            }).join('');
        }

        function getCombinedPainLocations() {
            const locs = Array.isArray(ui.lopqrst.L) ? ui.lopqrst.L.slice() : [];
            const freeInp = el('lopqrstFreeL');
            const freeVal = freeInp ? freeInp.value.trim() : '';
            if (freeVal && !locs.some((c) => c.toLowerCase() === freeVal.toLowerCase())) {
                locs.push(freeVal);
            }
            return locs;
        }

        function renderPainBodyStage() {
            const stage = el('painBodyStage');
            if (stage) {
                stage.innerHTML = generateAlignedBodySvg('pain', ui.lopqrst.L, false);
            }
            const locs = getCombinedPainLocations();
            const pill = el('painSelectedSitePill');
            if (pill) {
                pill.innerText = 'Location: ' + (locs.length ? locs.join(', ') : 'None');
                pill.classList.toggle('injury-pill', locs.length > 0);
            }
            updatePainScoreUI();
        }

        function syncSampleToSummaryInput() {
            if (ui.sample.P && ui.sample.P.length > 0) {
                el('caseSummary').value = 'PMH: ' + ui.sample.P.join(', ');
            } else {
                el('caseSummary').value = '';
            }
            scheduleReportRender();
            scheduleDebouncedSave();
        }

        function updateSampleChipsUI() {
            if (el('btnToggleSample')) el('btnToggleSample').classList.toggle('selected', ui.sampleOpen);
            if (el('sampleBuilderDrawer')) el('sampleBuilderDrawer').classList.toggle('hidden', !ui.sampleOpen);
            const box = el('sampleChipsP');
            if (!box) return;
            box.querySelectorAll('.mini-chip-btn').forEach((btn) => {
                btn.classList.toggle('selected', ui.sample.P.includes(btn.getAttribute('data-val')));
            });
        }

        function getLopqrstCombinedObject() {
            const order = ['L', 'O', 'P', 'Q', 'R', 'S', 'T'];
            const res = {};
            order.forEach((k) => {
                const chips = Array.isArray(ui.lopqrst[k]) ? ui.lopqrst[k].slice() : [];
                const freeInp = el('lopqrstFree' + k);
                const freeVal = freeInp ? freeInp.value.trim() : '';
                if (freeVal && !chips.some((c) => c.toLowerCase() === freeVal.toLowerCase())) {
                    chips.push(freeVal);
                }
                res[k] = chips;
            });
            return res;
        }

        function formatPainLocationText(lop) {
            if (!lop || typeof lop !== 'object' || !Array.isArray(lop.L)) return '';
            return lop.L.join(', ');
        }

        function formatOpqrstOnlyText(lop) {
            if (!lop || typeof lop !== 'object') return '';
            const order = ['O', 'P', 'Q', 'R', 'S', 'T'];
            const parts = [];
            order.forEach((k) => {
                if (Array.isArray(lop[k]) && lop[k].length > 0) {
                    parts.push(k + ': ' + lop[k].join(', '));
                }
            });
            return parts.join(' | ');
        }

        function formatLopqrstText(lop) {
            if (!lop || typeof lop !== 'object') return '';
            const order = ['L', 'O', 'P', 'Q', 'R', 'S', 'T'];
            const parts = [];
            order.forEach((k) => {
                if (Array.isArray(lop[k]) && lop[k].length > 0) {
                    parts.push(k + ': ' + lop[k].join(', '));
                }
            });
            return parts.join(' | ');
        }

        function updateLopqrstUI() {
            if (el('btnToggleLopqrst')) el('btnToggleLopqrst').classList.toggle('selected', ui.lopqrstOpen);
            if (el('lopqrstDrawer')) el('lopqrstDrawer').classList.toggle('hidden', !ui.lopqrstOpen);
            renderPainBodyStage();
            ['O', 'P', 'Q', 'R', 'S', 'T'].forEach((part) => {
                const box = el('lopqrstChips' + part);
                if (!box) return;
                box.querySelectorAll('.mini-chip-btn').forEach((btn) => {
                    btn.classList.toggle('selected', ui.lopqrst[part].includes(btn.getAttribute('data-val')));
                });
            });
        }

        function updateSexUI() {
            el('btnSexMale').className = state.patientSex === 'Male' ? 'choice-btn active' : 'choice-btn';
            el('btnSexFemale').className = state.patientSex === 'Female' ? 'choice-btn active' : 'choice-btn';
        }

        function formatHandoverPartyDisplay() {
            if (!state.handoverParty) return '';
            if (state.handoverParty === 'Ambulance') {
                const num = (state.handoverAmbulanceNo || '').trim();
                return num ? ('Ambulance (A' + num + ')') : 'Ambulance';
            }
            if (state.handoverParty === 'A&E') {
                return state.handoverHospital ? ('A&E (' + state.handoverHospital + ')') : 'A&E';
            }
            return state.handoverParty;
        }

        function updateHandoverPartyUI() {
            el('btnHandoverAmbulance').className = state.handoverParty === 'Ambulance' ? 'choice-btn active' : 'choice-btn';
            el('btnHandoverAe').className = state.handoverParty === 'A&E' ? 'choice-btn active' : 'choice-btn';
            const ambGrp = el('ambulanceCallsignGroup');
            if (ambGrp) {
                ambGrp.classList.toggle('hidden', state.handoverParty !== 'Ambulance');
            }
            const aeGrp = el('aeHospitalGroup');
            if (aeGrp) {
                aeGrp.classList.toggle('hidden', state.handoverParty !== 'A&E');
            }
            if (el('btnAeTmh')) el('btnAeTmh').className = state.handoverHospital === 'TMH' ? 'choice-btn active' : 'choice-btn';
            if (el('btnAePyneh')) el('btnAePyneh').className = state.handoverHospital === 'PYNEH' ? 'choice-btn active' : 'choice-btn';
        }

        function updateAllergyPresetUI() {
            const cur = el('allergyStatus').value.trim();
            document.querySelectorAll('[data-action="set-allergy-preset"]').forEach((btn) => {
                btn.classList.toggle('selected', btn.getAttribute('data-val') === cur);
            });
        }

        /* 8. PART 3 */
        function buildPupilSizeButtons() {
            ['L', 'R'].forEach((eye) => {
                const box = el(eye === 'L' ? 'pupilLeftSizes' : 'pupilRightSizes');
                if (!box) return;
                let html = '';
                for (let s = 1; s <= 8; s++) {
                    const px = (s * 2.5 + 0.5).toFixed(1);
                    html += '<button type="button" data-action="set-pupil-size" data-eye="' + eye + '" data-val="' + s + '" class="pupil-size-btn">' +
                        '<span class="pupil-gauge-slot"><span class="pupil-gauge-dot" style="width:' + px + 'px;height:' + px + 'px;"></span></span>' +
                        '<span class="pupil-size-num">' + s + '</span></button>';
                }
                box.innerHTML = html;
            });
        }

        function updateHstixStatusUI() {
            const raw = el('hstixInput').value.trim();
            const pill = el('hstixStatusPill');
            if (!pill) return;
            if (raw === '' || isNaN(Number(raw))) {
                pill.innerText = 'Not Set';
                pill.className = 'status-pill';
                return;
            }
            const val = Number(raw);
            if (val < 4.0) {
                pill.innerText = val.toFixed(1) + ' mmol/L (Hypo)';
                pill.className = 'status-pill pill-critical';
            } else if (val > 8.0) {
                pill.innerText = val.toFixed(1) + ' mmol/L (Hyper)';
                pill.className = 'status-pill pill-active';
            } else {
                pill.innerText = val.toFixed(1) + ' mmol/L (Normal)';
                pill.className = 'status-pill pill-active';
            }
        }


        function updateTempAssessStatusUI() {
            const raw = el('temp') ? el('temp').value.trim() : '';
            const pill = el('tempAssessStatusPill');
            if (!pill) return;
            if (raw === '' || isNaN(Number(raw))) {
                pill.innerText = 'Not Set';
                pill.className = 'status-pill';
                return;
            }
            const val = Number(raw);
            const route = el('tempRoute') ? el('tempRoute').value : 'Tympanic';
            pill.innerText = val.toFixed(1) + '°C (' + route + ')';
            pill.className = (val < 35.0 || val > 38.5) ? 'status-pill pill-critical' : 'status-pill pill-active';
        }

        function updateAssessTabUI() {
            const tab = ui.activeAssessTab;
            if (el('btnSelAssessPupil')) el('btnSelAssessPupil').classList.toggle('active', tab === 'pupil');
            if (el('btnSelAssessPain')) el('btnSelAssessPain').classList.toggle('active', tab === 'pain');
            if (el('btnSelAssessHstix')) el('btnSelAssessHstix').classList.toggle('active', tab === 'hstix');
            if (el('btnSelAssessTemp')) el('btnSelAssessTemp').classList.toggle('active', tab === 'temp');

            if (el('assessBlockPupil')) el('assessBlockPupil').classList.toggle('hidden', tab !== 'pupil');
            if (el('assessBlockPain')) el('assessBlockPain').classList.toggle('hidden', tab !== 'pain');
            if (el('assessBlockHstix')) el('assessBlockHstix').classList.toggle('hidden', tab !== 'hstix');
            if (el('assessBlockTemp')) el('assessBlockTemp').classList.toggle('hidden', tab !== 'temp');

            const subRow = el('assessSubmitRow');
            if (subRow) {
                subRow.classList.toggle('hidden', !tab);
                subRow.style.display = tab ? 'flex' : 'none';
            }
        }

        function updatePainScoreUI() {
            const pill = el('painStatusPill');
            const val = ui.selectedPainScore;
            document.querySelectorAll('#painScoreGrid .pain-num-btn').forEach((btn) => {
                const n = Number(btn.getAttribute('data-val'));
                btn.className = 'pain-num-btn';
                if (val !== null && n === val) {
                    if (n <= 3) btn.classList.add('selected-mild');
                    else if (n <= 6) btn.classList.add('selected-mod');
                    else btn.classList.add('selected-sev');
                }
            });
            if (!pill) return;
            const locs = getCombinedPainLocations();
            const locStr = locs.length ? locs.join(', ') : '';
            if (val === null && !locStr) {
                pill.innerText = 'Not Set';
                pill.className = 'status-pill';
            } else {
                const parts = [];
                if (locStr) parts.push(locStr);
                if (val !== null) {
                    const sev = val === 0 ? 'No Pain' : (val <= 3 ? 'Mild' : (val <= 6 ? 'Moderate' : 'Severe'));
                    parts.push(val + '/10 (' + sev + ')');
                }
                pill.innerText = parts.join(' · ');
                pill.className = (val !== null && val >= 7) ? 'status-pill pill-critical' : 'status-pill pill-active';
            }
        }

        function resetAssessmentForm() {
            ui.editingAssessmentIdx = null;
            ui.pupilLSize = null;
            ui.pupilLReact = '';
            ui.pupilRSize = null;
            ui.pupilRReact = '';
            ui.selectedPainScore = null;
            ui.lopqrst = { L: [], O: [], P: [], Q: [], R: [], S: [], T: [] };
            ['L', 'O', 'P', 'Q', 'R', 'S', 'T'].forEach((k) => {
                if (el('lopqrstFree' + k)) el('lopqrstFree' + k).value = '';
            });
            document.querySelectorAll('#pupilQuickPresets .preset-btn').forEach((b) => b.classList.remove('selected'));
            el('hstixInput').value = '';
            el('hstixTimeInput').value = '';
            if (el('temp')) el('temp').value = '';
            if (el('tempRoute')) el('tempRoute').value = 'Tympanic';
            if (el('tempTimeInput')) el('tempTimeInput').value = '';
            if (el('btnAddAssessment')) el('btnAddAssessment').innerHTML = '<span>➕ Add Assessment Record</span>';
            if (el('btnCancelAssessmentEdit')) el('btnCancelAssessmentEdit').classList.add('hidden');
            updatePupilsUI();
            updatePainScoreUI();
            updateLopqrstUI();
            updateHstixStatusUI();
            updateTempAssessStatusUI();
            ui.activeAssessTab = '';
            updateAssessTabUI();
        }

        function renderAssessmentMiniList() {
            const box = el('assessmentMiniList');
            if (!box) return;
            if (state.assessmentItems.length === 0) {
                box.innerHTML = '';
                return;
            }
            box.innerHTML = state.assessmentItems.map((item, idx) => {
                const parts = [];
                if (item.pupils) parts.push('Pupils: ' + item.pupils);
                const pLoc = formatPainLocationText(item.lopqrst);
                const pOpq = formatOpqrstOnlyText(item.lopqrst);
                if ((item.painScore !== null && item.painScore !== undefined && item.painScore !== '') || pLoc || pOpq) {
                    const headParts = [];
                    if (pLoc) headParts.push(pLoc);
                    if (item.painScore !== null && item.painScore !== undefined && item.painScore !== '') {
                        headParts.push(item.painScore + '/10');
                    }
                    parts.push('Pain: ' + (headParts.join(' — ') || 'Assessed') + (pOpq ? ' (' + pOpq + ')' : ''));
                }
                if (item.hstix) parts.push('H\'stix: ' + item.hstix + ' mmol/L');
                if (item.temp) parts.push('Temp: ' + item.temp + '°C (' + (item.tempRoute || 'Tympanic') + ')');
                return '<div class="logged-mini-item">' +
                    '<div><span style="font-family:var(--font-mono);font-weight:700;color:#a5b4fc;">[' + escapeHtml(item.time) + ']</span> ' +
                    '<span>' + escapeHtml(parts.join(' • ') || '—') + '</span></div>' +
                    '<div style="white-space:nowrap;">' +
                        '<button type="button" data-action="edit-assessment" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                        '<button type="button" data-action="del-assessment" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                    '</div>' +
                '</div>';
            }).join('');
        }

        function updateAvpuUI() {
            ['A', 'V', 'P', 'U'].forEach((lvl) => {
                const btn = el('btnAvpu' + lvl);
                if (ui.selectedAvpu === lvl) {
                    btn.className = (lvl === 'P' || lvl === 'U') ? 'avpu-btn active-priority' : 'avpu-btn active';
                } else {
                    btn.className = 'avpu-btn';
                }
            });
        }

        function getCurrentGcsTotal() {
            const custom = el('gcsCustomInput') ? el('gcsCustomInput').value.trim() : '';
            if (custom !== '') {
                const num = Number(custom);
                if (!isNaN(num) && num > 0) return num;
            }
            if (ui.gcsEye !== null && ui.gcsVerbal !== null && ui.gcsMotor !== null) {
                return ui.gcsEye + ui.gcsVerbal + ui.gcsMotor;
            }
            return null;
        }

        function updateAirwayUI() {
            const gcsTotal = getCurrentGcsTotal();
            const isLowConscious = (ui.selectedAvpu === 'P' || ui.selectedAvpu === 'U' || (gcsTotal !== null && gcsTotal <= 8));
            const isHighConscious = (!isLowConscious && (ui.selectedAvpu === 'A' || ui.selectedAvpu === 'V' || (gcsTotal !== null && gcsTotal > 8)));

            if (isHighConscious) {
                ui.airwayPatent = 'Yes';
                ui.airwayAdjunct = '';
                ui.airwayAdjunctSize = '';
            }

            const airwayBox = el('airwayBox');
            if (airwayBox) {
                const showAirway = isLowConscious || ui.airwayPatent === 'No';
                airwayBox.classList.toggle('hidden', !showAirway);
            }

            el('btnAirwayYes').className = ui.airwayPatent === 'Yes' ? 'choice-btn active' : 'choice-btn';
            el('btnAirwayNo').className = ui.airwayPatent === 'No' ? 'choice-btn active-priority' : 'choice-btn';
            el('airwayAdjunctGroup').classList.toggle('hidden', ui.airwayPatent !== 'No');
            const adjMap = { 'OPA': 'btnAdjOpa', 'NPA': 'btnAdjNpa', 'I-Gel': 'btnAdjIgel', 'ET-Tube': 'btnAdjEtt' };
            Object.keys(adjMap).forEach((k) => {
                el(adjMap[k]).className = ui.airwayAdjunct === k ? 'choice-btn active-priority' : 'choice-btn';
            });
            const igelGroup = el('igelSizeGroup');
            if (igelGroup) {
                const isPedi = Boolean(getPediatricParams());
                const targetGroup = isPedi ? 'pedi' : 'adult';
                const lbl = el('igelSizeLabel');
                if (lbl) lbl.textContent = isPedi ? 'i-gel® Size — Paediatric (<12 yrs)' : 'i-gel® Size — Adult';
                igelGroup.classList.toggle('hidden', ui.airwayPatent !== 'No' || ui.airwayAdjunct !== 'I-Gel');
                igelGroup.querySelectorAll('.color-size-btn').forEach((btn) => {
                    const grp = btn.getAttribute('data-igel-group');
                    const val = btn.getAttribute('data-val');
                    const isMatch = (grp === targetGroup);
                    btn.classList.toggle('hidden', !isMatch);
                    if (!isMatch && ui.airwayAdjunctSize === val) {
                        ui.airwayAdjunctSize = '';
                    }
                    btn.classList.toggle('selected', isMatch && val === ui.airwayAdjunctSize);
                });
            }
        }

        function syncDrawersUI() {
            el('gcsDrawerBody').classList.toggle('hidden', !ui.gcsOpen);
            el('gcsChevron').innerText = ui.gcsOpen ? '▴' : '▾';
        }

        function updateGcsUI() {
            document.querySelectorAll('#gcsDrawerBody .gcs-opt-btn').forEach((btn) => {
                const p = btn.getAttribute('data-part');
                const v = Number(btn.getAttribute('data-val'));
                const sel = (p === 'E' && ui.gcsEye === v) || (p === 'V' && ui.gcsVerbal === v) || (p === 'M' && ui.gcsMotor === v);
                btn.classList.toggle('selected', sel);
            });

            el('gcsEyeBadge').innerText = ui.gcsEye !== null ? 'E' + ui.gcsEye : '—';
            el('gcsVerbalBadge').innerText = ui.gcsVerbal !== null ? 'V' + ui.gcsVerbal : '—';
            el('gcsMotorBadge').innerText = ui.gcsMotor !== null ? 'M' + ui.gcsMotor : '—';

            const eTxt = ui.gcsEye !== null ? 'E' + ui.gcsEye : 'E–';
            const vTxt = ui.gcsVerbal !== null ? 'V' + ui.gcsVerbal : 'V–';
            const mTxt = ui.gcsMotor !== null ? 'M' + ui.gcsMotor : 'M–';
            el('gcsBreakdownLabel').innerText = '(' + eTxt + ' ' + vTxt + ' ' + mTxt + ')';

            const custom = el('gcsCustomInput').value.trim();
            const is15 = custom === '' && ui.gcsEye === 4 && ui.gcsVerbal === 5 && ui.gcsMotor === 6;
            el('btnGcsQuick15Header').classList.toggle('active', is15);
            el('btnGcsQuick15Drawer').classList.toggle('active', is15);

            const bar = el('gcsTotalBar');
            const lbl = el('gcsTotalLabel');
            const pill = el('gcsStatusPill');

            if (custom !== '') {
                const num = Number(custom);
                const crit = !isNaN(num) && num > 0 && num <= 8;
                lbl.innerText = 'Total: ' + custom;
                bar.className = crit ? 'gcs-total-bar gcs-critical' : 'gcs-total-bar gcs-complete';
                pill.innerText = 'GCS: ' + custom;
                pill.className = crit ? 'status-pill pill-critical' : 'status-pill pill-active';
            } else if (ui.gcsEye !== null && ui.gcsVerbal !== null && ui.gcsMotor !== null) {
                const total = ui.gcsEye + ui.gcsVerbal + ui.gcsMotor;
                const crit = total <= 8;
                lbl.innerText = 'Total: ' + total + '/15';
                bar.className = crit ? 'gcs-total-bar gcs-critical' : 'gcs-total-bar gcs-complete';
                pill.innerText = 'GCS: ' + total + '/15 (E' + ui.gcsEye + ' V' + ui.gcsVerbal + ' M' + ui.gcsMotor + ')';
                pill.className = crit ? 'status-pill pill-critical' : 'status-pill pill-active';
            } else if (ui.gcsEye !== null || ui.gcsVerbal !== null || ui.gcsMotor !== null) {
                lbl.innerText = 'Total: Incomplete';
                bar.className = 'gcs-total-bar';
                pill.innerText = 'GCS: ' + eTxt + ' ' + vTxt + ' ' + mTxt;
                pill.className = 'status-pill pill-active';
            } else {
                lbl.innerText = 'Total: Not Set';
                bar.className = 'gcs-total-bar';
                pill.innerText = 'Not Set';
                pill.className = 'status-pill';
            }
            updateAirwayUI();
        }

        function formatPupilSummary() {
            const hasL = ui.pupilLSize !== null || ui.pupilLReact !== '';
            const hasR = ui.pupilRSize !== null || ui.pupilRReact !== '';
            if (!hasL && !hasR) return '';
            const l = 'L ' + (ui.pupilLSize !== null ? ui.pupilLSize + 'mm' : '?') + (ui.pupilLReact ? ' (' + ui.pupilLReact + ')' : '');
            const r = 'R ' + (ui.pupilRSize !== null ? ui.pupilRSize + 'mm' : '?') + (ui.pupilRReact ? ' (' + ui.pupilRReact + ')' : '');
            return l + ' / ' + r;
        }

        function updatePupilsUI() {
            document.querySelectorAll('#assessmentPanelDrawer .pupil-size-btn').forEach((btn) => {
                const eye = btn.getAttribute('data-eye');
                const size = Number(btn.getAttribute('data-val'));
                btn.classList.toggle('selected', (eye === 'L' && ui.pupilLSize === size) || (eye === 'R' && ui.pupilRSize === size));
            });

            document.querySelectorAll('#assessmentPanelDrawer [data-action="set-pupil-react"]').forEach((btn) => {
                const eye = btn.getAttribute('data-eye');
                const val = btn.getAttribute('data-val');
                btn.classList.toggle('active', (eye === 'L' && ui.pupilLReact === val) || (eye === 'R' && ui.pupilRReact === val));
            });

            el('pupilLeftReadout').innerText = (ui.pupilLSize !== null || ui.pupilLReact)
                ? ((ui.pupilLSize !== null ? ui.pupilLSize + 'mm ' : '') + (ui.pupilLReact ? '(' + ui.pupilLReact + ')' : ''))
                : '—';
            el('pupilRightReadout').innerText = (ui.pupilRSize !== null || ui.pupilRReact)
                ? ((ui.pupilRSize !== null ? ui.pupilRSize + 'mm ' : '') + (ui.pupilRReact ? '(' + ui.pupilRReact + ')' : ''))
                : '—';

            const updateEyeVisual = (svgId, metaId, size, react) => {
                const svgCircle = el(svgId);
                if (svgCircle) {
                    if (size !== null && size !== undefined) {
                        svgCircle.setAttribute('r', (size * 2.6).toFixed(1));
                        svgCircle.classList.remove('unset');
                    } else {
                        svgCircle.setAttribute('r', '7.8');
                        svgCircle.classList.add('unset');
                    }
                }
                const metaEl = el(metaId);
                if (metaEl) {
                    if (size === null && !react) {
                        metaEl.innerHTML = 'Not set';
                    } else {
                        const szHtml = size !== null ? ('<span>' + size + 'mm</span>') : '<span>?mm</span>';
                        let rHtml = '';
                        if (react === '+') rHtml = '<span class="pupil-react-tag brisk">Brisk +</span>';
                        else if (react === '±') rHtml = '<span class="pupil-react-tag sluggish">Sluggish ±</span>';
                        else if (react === '-') rHtml = '<span class="pupil-react-tag fixed">Fixed -</span>';
                        metaEl.innerHTML = szHtml + rHtml;
                    }
                }
            };
            updateEyeVisual('pupilSvgL', 'pupilVisMetaL', ui.pupilLSize, ui.pupilLReact);
            updateEyeVisual('pupilSvgR', 'pupilVisMetaR', ui.pupilRSize, ui.pupilRReact);

            const aniso = ui.pupilLSize !== null && ui.pupilRSize !== null && Math.abs(ui.pupilLSize - ui.pupilRSize) >= 2;
            if (el('pupilAnisoBadge')) el('pupilAnisoBadge').classList.toggle('hidden', !aniso);

            const summary = formatPupilSummary();
            const pill = el('pupilStatusPill');
            if (summary) {
                const abn = ui.pupilLReact === '-' || ui.pupilRReact === '-' ||
                    (ui.pupilLSize !== null && ui.pupilRSize !== null && Math.abs(ui.pupilLSize - ui.pupilRSize) >= 2);
                pill.innerText = 'Pupils: ' + summary;
                pill.className = abn ? 'status-pill pill-critical' : 'status-pill pill-active';
            } else {
                pill.innerText = 'Not Set';
                pill.className = 'status-pill';
            }
        }

        function syncO2FlowDropdown(equipName, preferredFlow) {
            const flowSelect = el('o2Flow');
            const cfg = O2_EQUIPMENT_CONFIG[equipName] || O2_EQUIPMENT_CONFIG['Room Air (RA)'];
            if (!cfg.flows || cfg.flows.length === 0) {
                flowSelect.innerHTML = '<option value="">—</option>';
                flowSelect.value = '';
                flowSelect.disabled = true;
                return;
            }
            flowSelect.disabled = false;
            flowSelect.innerHTML = cfg.flows.map((f) => '<option value="' + escapeHtml(f) + '">' + escapeHtml(f) + '</option>').join('');
            flowSelect.value = (preferredFlow && cfg.flows.includes(preferredFlow)) ? preferredFlow : cfg.defaultFlow;
        }

        function formatO2Combined(equipName, flowRate) {
            const eq = equipName || 'Room Air (RA)';
            const cfg = O2_EQUIPMENT_CONFIG[eq];
            if (!cfg) return eq;
            if (eq === 'Ventilator') return 'Ventilator 100%';
            if (!cfg.flows || cfg.flows.length === 0 || !flowRate) return cfg.shortLabel;
            const compactFlow = flowRate.replace(/\s*L\/min$/i, 'L');
            return cfg.shortLabel + ' ' + compactFlow;
        }

        function parseStoredO2(row) {
            if (row.o2Equip && O2_EQUIPMENT_CONFIG[row.o2Equip]) {
                return { equip: row.o2Equip, flow: row.o2Flow || '' };
            }
            const legacy = String(row.o2 || 'Room Air (RA)');
            if (legacy.startsWith('Nasal Cannula')) {
                const m = legacy.match(/(\d+)\s*L/i);
                return { equip: 'Nasal Cannula', flow: m ? (m[1] + ' L/min') : '2 L/min' };
            }
            if (legacy.startsWith('NRB') || legacy.startsWith('Non-Rebreathing')) {
                const m = legacy.match(/(\d+)\s*L/i);
                return { equip: 'Non-Rebreathing Mask (NRB)', flow: m ? (m[1] + ' L/min') : '15 L/min' };
            }
            if (legacy.startsWith('BVM')) {
                const m = legacy.match(/(\d+)\s*L/i);
                return { equip: 'BVM', flow: m ? (m[1] + ' L/min') : '15 L/min' };
            }
            if (legacy.startsWith('Ventilator')) {
                return { equip: 'Ventilator', flow: '100%' };
            }
            return { equip: 'Room Air (RA)', flow: '' };
        }

        function updateLiveMapUI() {
            const s = el('sys').value.trim();
            const d = el('dia').value.trim();
            const h = el('hr').value.trim();
            const mapEl = el('liveMapPreview');
            const siEl = el('liveSiPreview');
            const pedi = getPediatricParams();
            const minSbp = pedi ? pedi.minSbp : 90;

            if (s !== '' && d !== '') {
                const m = Math.round(Number(d) + (Number(s) - Number(d)) / 3);
                mapEl.innerText = m + ' mmHg';
                mapEl.className = (Number(s) < minSbp || m < 65) ? 'calc-warn' : '';
            } else {
                mapEl.innerText = '—';
                mapEl.className = '';
            }

            if (siEl) {
                if (s !== '' && h !== '' && Number(s) > 0) {
                    const si = Number(h) / Number(s);
                    siEl.innerText = si.toFixed(2);
                    siEl.className = si >= 0.9 ? 'calc-warn' : '';
                } else {
                    siEl.innerText = '—';
                    siEl.className = '';
                }
            }
        }

        /* ==========================================================================
           8b. VITALS WHEEL PICKERS + PULSE / BREATHING QUALITY (prehospital)
           ========================================================================== */
        const WHEEL_ITEM_H = 40;
        let pickerState = null;

        const WHEEL_CONFIG = {
            bp: {
                title: 'Blood Pressure (mmHg)',
                cols: [
                    { id: 'sys', label: 'SYSTOLIC',  min: 40, max: 260, step: 1, def: 120, warn: (v) => v < 90 },
                    { id: 'dia', label: 'DIASTOLIC', min: 20, max: 160, step: 1, def: 80,  warn: (v) => v < 50 }
                ]
            },
            hr:   { title: 'Heart Rate (bpm)',     cols: [{ id: 'hr',   label: 'HR',   min: 0,  max: 250, step: 1,   def: 75,   warn: (v) => v < 50 || v > 120 }] },
            spo2: { title: 'SpO₂ (%)',             cols: [{ id: 'spo2', label: 'SpO₂', min: 50, max: 100, step: 1,   def: 98,   warn: (v) => v < 94 }] },
            rr:   { title: 'Resp. Rate (per min)', cols: [{ id: 'rr',   label: 'RR',   min: 0,  max: 60,  step: 1,   def: 16,   warn: (v) => v < 10 || v > 24 }] },
            temp: { title: 'Temperature (°C)',     cols: [{ id: 'temp', label: '°C',   min: 25, max: 43,  step: 0.1, def: 36.8, warn: (v) => v < 35 || v > 38.5 }] },
            patientAge: { title: 'Patient Age (yrs)', cols: [{ id: 'patientAge', label: 'AGE (YRS)', min: 0, max: 120, step: 1, def: 45 }] }
        };

        const qOpt = (v, abn) => ({ v: v, abn: Boolean(abn) });

        const QUALITY_CONFIG = {
            pulse: {
                title: 'Pulse Quality',
                stateKey: 'pulseQual',
                btnId: 'btnPulseQual',
                textId: 'pulseQualText',
                presets: [
                    { label: 'Normal',         vals: ['Normal'] },
                    { label: 'Weak / Thready', vals: ['Weak / Thready'] },
                    { label: 'Irregular',      vals: ['Irregular'] },
                    { label: 'Absent',         vals: ['Absent'] }
                ],
                groups: [
                    { id: 'character', label: 'Volume / Character', multi: false, opts: [
                        qOpt('Normal'), qOpt('Strong'), qOpt('Weak / Thready', true), qOpt('Bounding', true), qOpt('Absent', true)
                    ]},
                    { id: 'rhythm', label: 'Rhythm', multi: false, opts: [
                        qOpt('Regular'), qOpt('Irregular', true), qOpt('Irregularly irregular', true)
                    ]},
                    { id: 'site', label: 'Palpated at / Source', multi: false, opts: [
                        qOpt('Radial'), qOpt('Brachial'), qOpt('Carotid'), qOpt('Femoral'), qOpt('Pedal'), qOpt('Monitor')
                    ]}
                ]
            },
            breath: {
                title: 'Breathing Quality',
                stateKey: 'breathQual',
                btnId: 'btnBreathQual',
                textId: 'breathQualText',
                presets: [
                    { label: 'Normal',   vals: ['Normal'] },
                    { label: 'Laboured', vals: ['Laboured'] },
                    { label: 'Wheeze',   vals: ['Wheeze'] },
                    { label: 'Apnoeic',  vals: ['Apnoeic'] }
                ],
                groups: [
                    { id: 'effort', label: 'Effort / Depth', multi: false, opts: [
                        qOpt('Normal'), qOpt('Laboured', true), qOpt('Shallow', true), qOpt('Deep', true), qOpt('Apnoeic', true)
                    ]},
                    { id: 'pattern', label: 'Pattern', multi: false, opts: [
                        qOpt('Regular'), qOpt('Irregular', true), qOpt('Gasping / Agonal', true), qOpt('Cheyne-Stokes', true), qOpt('Kussmaul', true)
                    ]},
                    { id: 'chest', label: 'Chest Movement', multi: false, opts: [
                        qOpt('Symmetrical'), qOpt('Asymmetrical', true), qOpt('Paradoxical', true), qOpt('Reduced rise', true)
                    ]},
                    { id: 'sounds', label: 'Air Entry / Added Sounds', multi: true, exclusive: 'Clear', opts: [
                        qOpt('Clear'), qOpt('Wheeze', true), qOpt('Stridor', true), qOpt('Crackles', true), qOpt('Gurgling', true), qOpt('Snoring', true),
                        qOpt('Reduced air entry L', true), qOpt('Reduced air entry R', true), qOpt('Absent air entry L', true), qOpt('Absent air entry R', true)
                    ]},
                    { id: 'distress', label: 'Work of Breathing / Distress', multi: true, opts: [
                        qOpt('Accessory muscle use', true), qOpt('Tracheal tug', true), qOpt('Intercostal recession', true), qOpt('Nasal flaring', true),
                        qOpt('Tripod position', true), qOpt('Short phrases only', true), qOpt('Cyanosis', true)
                    ]}
                ]
            },
            perfusion: {
                title: 'Perfusion Status',
                stateKey: 'perfusionQual',
                btnId: 'btnPerfusionQual',
                textId: 'perfusionQualText',
                presets: [
                    { label: 'Pink, Warm & Dry',    vals: ['Pink, Warm & Dry'] },
                    { label: 'Pale, Cold & Clammy', vals: ['Pale, Cold & Clammy'] },
                    { label: 'Mottled / Cyanotic',  vals: ['Mottled / Cyanotic'] },
                    { label: 'Warm & Flushed',      vals: ['Warm & Flushed'] }
                ],
                groups: [
                    { id: 'overall', label: 'Overall Perfusion', multi: false, opts: [
                        qOpt('Pink, Warm & Dry'), qOpt('Pale, Cold & Clammy', true), qOpt('Mottled / Cyanotic', true), qOpt('Warm & Flushed', true)
                    ]},
                    { id: 'crt', label: 'Capillary Refill Time (CRT)', multi: false, opts: [
                        qOpt('CRT < 2s'), qOpt('CRT 2–3s', true), qOpt('CRT > 3s', true)
                    ]}
                ]
            }
        };

        function qualFindGroup(key, v) {
            return QUALITY_CONFIG[key].groups.find((g) => g.opts.some((op) => op.v === v));
        }

        function qualIsAbn(key, v) {
            const g = qualFindGroup(key, v);
            if (!g) return false;
            const op = g.opts.find((x) => x.v === v);
            return Boolean(op && op.abn);
        }

        function orderedQual(key, list) {
            const out = [];
            QUALITY_CONFIG[key].groups.forEach((g) => g.opts.forEach((op) => {
                if (Array.isArray(list) && list.includes(op.v)) out.push(op.v);
            }));
            return out;
        }

        function qualHtml(key, list) {
            if (!Array.isArray(list) || list.length === 0) return '';
            const spans = list.map((v) =>
                '<span class="' + (qualIsAbn(key, v) ? 'clinical-alert' : '') + '">' + escapeHtml(v) + '</span>'
            ).join(', ');
            return '<div style="font-size:0.66rem;color:#475569;margin-top:2px;line-height:1.3;font-weight:600;">' + spans + '</div>';
        }

        function toggleQuality(key, v) {
            const cfg = QUALITY_CONFIG[key];
            const g = qualFindGroup(key, v);
            if (!cfg || !g) return;
            let list = ui[cfg.stateKey];
            if (list.includes(v)) {
                ui[cfg.stateKey] = list.filter((x) => x !== v);
                return;
            }
            const groupVals = g.opts.map((op) => op.v);
            if (!g.multi) {
                list = list.filter((x) => !groupVals.includes(x));
            } else if (g.exclusive) {
                list = (v === g.exclusive) ? list.filter((x) => !groupVals.includes(x)) : list.filter((x) => x !== g.exclusive);
            }
            list.push(v);
            ui[cfg.stateKey] = list;
        }

        function updateQualityButtons() {
            const pBox = el('pulseQuickChips');
            if (pBox) {
                pBox.querySelectorAll('[data-action="quick-pulse-qual"]').forEach((b) => {
                    const v = b.getAttribute('data-val');
                    const on = ui.pulseQual.includes(v);
                    b.className = 'qual-qchip' + (on ? (v === 'Normal' ? ' active-norm' : ' active-abn') : '');
                });
            }
            const bBox = el('breathQuickChips');
            if (bBox) {
                bBox.querySelectorAll('[data-action="quick-breath-qual"]').forEach((b) => {
                    const v = b.getAttribute('data-val');
                    const on = ui.breathQual.includes(v);
                    b.className = 'qual-qchip' + (on ? (v === 'Normal' ? ' active-norm' : ' active-abn') : '');
                });
            }
            const perfBox = el('perfQuickChips');
            if (perfBox) {
                perfBox.querySelectorAll('[data-action="quick-perf-qual"]').forEach((b) => {
                    const v = b.getAttribute('data-val');
                    const on = ui.perfusionQual.includes(v);
                    b.className = 'qual-qchip' + (on ? (v === 'Pink, Warm & Dry' ? ' active-norm' : ' active-abn') : '');
                });
            }

            Object.keys(QUALITY_CONFIG).forEach((key) => {
                const cfg = QUALITY_CONFIG[key];
                const btn = el(cfg.btnId);
                const txt = el(cfg.textId);
                if (!btn || !txt) return;
                const list = orderedQual(key, ui[cfg.stateKey]);
                const hasAbn = list.some((v) => qualIsAbn(key, v));
                const quickVals = key === 'pulse'
                    ? ['Normal', 'Weak / Thready', 'Irregular']
                    : (key === 'breath'
                        ? ['Normal', 'Laboured', 'Wheeze']
                        : ['Pink, Warm & Dry', 'Pale, Cold & Clammy', 'Mottled / Cyanotic']);
                const extraVals = list.filter((v) => !quickVals.includes(v));
                btn.className = 'qual-qchip more-btn' + (extraVals.length ? (hasAbn ? ' active-abn' : ' active-norm') : '');
                txt.innerText = extraVals.length ? extraVals.join(' · ') : 'More ▾';
            });
        }

        function showPicker() {
            if (document.activeElement && typeof document.activeElement.blur === 'function') {
                document.activeElement.blur();
            }
            el('pickerSheet').classList.remove('hidden');
            document.body.classList.add('picker-open');
        }

        function closePicker() {
            el('pickerSheet').classList.add('hidden');
            document.body.classList.remove('picker-open');
            pickerState = null;
            updateQualityButtons();
        }

        function openQualitySheet(key) {
            const cfg = QUALITY_CONFIG[key];
            if (!cfg) return;
            pickerState = { mode: 'quality', key: key };
            if (el('pickerDoneBtn')) el('pickerDoneBtn').style.visibility = '';
            el('pickerTitle').innerText = cfg.title;
            el('pickerHint').innerText = 'Tap to select — red = abnormal finding';
            el('pickerBody').className = 'picker-body';
            showPicker();
            renderQualitySheet();
        }

        function renderQualitySheet() {
            if (!pickerState || pickerState.mode !== 'quality') return;
            const key = pickerState.key;
            const cfg = QUALITY_CONFIG[key];
            const sel = ui[cfg.stateKey];
            const body = el('pickerBody');
            const st = body.scrollTop;

            let html = '<div class="qual-group"><div class="qual-group-label"><span>Quick set</span></div><div class="qual-chips">';
            cfg.presets.forEach((p, i) => {
                html += '<button type="button" data-action="quality-preset" data-q="' + key + '" data-val="' + i + '" class="qual-chip qual-chip-preset">' + escapeHtml(p.label) + '</button>';
            });
            html += '</div></div>';

            cfg.groups.forEach((g) => {
                html += '<div class="qual-group"><div class="qual-group-label"><span>' + escapeHtml(g.label) + '</span>' +
                        '<span class="qual-group-mode">' + (g.multi ? 'select any' : 'select one') + '</span></div><div class="qual-chips">';
                g.opts.forEach((op) => {
                    const on = sel.includes(op.v);
                    html += '<button type="button" data-action="toggle-quality" data-q="' + key + '" data-val="' + escapeHtml(op.v) + '" class="qual-chip' +
                            (on ? (op.abn ? ' selected abn' : ' selected') : '') + '">' + escapeHtml(op.v) + '</button>';
                });
                html += '</div></div>';
            });

            body.innerHTML = html;
            body.scrollTop = st;
        }

        function buildWheelValues(col) {
            const out = [];
            const dec = col.step < 1;
            const mult = dec ? 10 : 1;
            const lo = Math.round(col.min * mult);
            const hi = Math.round(col.max * mult);
            const st = Math.round(col.step * mult);
            for (let n = lo; n <= hi; n += st) out.push(dec ? (n / mult).toFixed(1) : String(n));
            return out;
        }

        function wheelIndexOf(vp) {
            const n = vp._items ? vp._items.length : 0;
            return Math.max(0, Math.min(n - 1, Math.round(vp.scrollTop / WHEEL_ITEM_H)));
        }

        function refreshWheelActive(vp) {
            const items = vp._items;
            if (!items || !items.length) return;
            const idx = wheelIndexOf(vp);
            if (vp._activeIdx === idx) return;
            if (vp._activeIdx !== undefined && vp._activeIdx !== null && items[vp._activeIdx]) {
                items[vp._activeIdx].classList.remove('active');
            }
            items[idx].classList.add('active');
            vp._activeIdx = idx;
        }

        let wheelAutoCloseTimer = null;

        function scheduleWheelAutoCommit() {
            // Disabled for in-flight / turbulence safety: require explicit Done tap
            clearTimeout(wheelAutoCloseTimer);
        }

        function openWheel(key) {
            const cfg = WHEEL_CONFIG[key];
            if (!cfg) return;
            clearTimeout(wheelAutoCloseTimer);
            pickerState = {
                mode: 'wheel',
                key: key,
                colsCount: cfg.cols.length,
                touchedCols: new Set()
            };
            if (el('pickerDoneBtn')) el('pickerDoneBtn').style.visibility = '';
            el('pickerTitle').innerText = cfg.title;
            el('pickerHint').innerText = cfg.cols.length > 1
                ? 'Scroll or tap both columns — tap Done to apply'
                : 'Scroll or tap a value — tap Done to apply';

            const body = el('pickerBody');
            body.className = 'picker-body wheel-columns';
            body.innerHTML = cfg.cols.map((col) => {
                const items = buildWheelValues(col).map((v, i) =>
                    '<div class="wheel-item' + ((col.warn && col.warn(Number(v))) ? ' warn' : '') + '" data-action="wheel-tap" data-idx="' + i + '" data-v="' + v + '">' + v + '</div>'
                ).join('');
                return '<div class="wheel-col"><div class="wheel-col-label">' + escapeHtml(col.label) + '</div>' +
                       '<div class="wheel-frame"><div class="wheel-band"></div>' +
                       '<div class="wheel-viewport" data-col="' + col.id + '"><div class="wheel-spacer"></div>' + items + '<div class="wheel-spacer"></div></div></div></div>';
            }).join('');

            showPicker();

            cfg.cols.forEach((col) => {
                const vp = body.querySelector('.wheel-viewport[data-col="' + col.id + '"]');
                vp._items = Array.from(vp.querySelectorAll('.wheel-item'));
                vp._activeIdx = null;
                vp._initDone = false;
                const cur = el(col.id).value.trim();
                let idx = -1;
                if (cur !== '' && !isNaN(Number(cur))) {
                    idx = vp._items.findIndex((it) => Number(it.getAttribute('data-v')) === Number(cur));
                }
                if (idx < 0) {
                    idx = vp._items.findIndex((it) => Number(it.getAttribute('data-v')) === col.def);
                }
                if (idx < 0) idx = 0;
                vp.scrollTop = idx * WHEEL_ITEM_H;
                refreshWheelActive(vp);
                setTimeout(() => { vp._initDone = true; }, 80);
            });
        }

        function openTimeWheel(targetInputId, customCallback) {
            clearTimeout(wheelAutoCloseTimer);
            const inp = targetInputId ? el(targetInputId) : null;
            const curStr = inp ? inp.value.trim() : '';
            const now = new Date();
            let defH = now.getHours();
            let defM = now.getMinutes();
            const m = curStr.match(/^(\d{1,2}):(\d{2})$/);
            if (m) {
                defH = Math.min(23, Math.max(0, Number(m[1])));
                defM = Math.min(59, Math.max(0, Number(m[2])));
            }

            pickerState = {
                mode: 'wheel',
                key: 'time',
                targetInputId: targetInputId,
                customCallback: customCallback || null,
                colsCount: 2,
                touchedCols: new Set()
            };
            if (el('pickerDoneBtn')) el('pickerDoneBtn').style.visibility = '';
            el('pickerTitle').innerText = 'Select Time (24h)';
            el('pickerHint').innerText = 'Scroll or tap HH & MM — tap Done to apply';

            const hours = Array.from({ length: 24 }, (_, i) => (i < 10 ? '0' : '') + i);
            const mins = Array.from({ length: 60 }, (_, i) => (i < 10 ? '0' : '') + i);

            const body = el('pickerBody');
            body.className = 'picker-body wheel-columns';
            body.innerHTML =
                '<div class="wheel-col"><div class="wheel-col-label">HOUR (HH)</div>' +
                    '<div class="wheel-frame"><div class="wheel-band"></div>' +
                    '<div class="wheel-viewport" data-col="timeHH"><div class="wheel-spacer"></div>' +
                    hours.map((v, i) => '<div class="wheel-item" data-action="wheel-tap" data-idx="' + i + '" data-v="' + v + '">' + v + '</div>').join('') +
                    '<div class="wheel-spacer"></div></div></div></div>' +
                '<div class="wheel-col"><div class="wheel-col-label">MIN (MM)</div>' +
                    '<div class="wheel-frame"><div class="wheel-band"></div>' +
                    '<div class="wheel-viewport" data-col="timeMM"><div class="wheel-spacer"></div>' +
                    mins.map((v, i) => '<div class="wheel-item" data-action="wheel-tap" data-idx="' + i + '" data-v="' + v + '">' + v + '</div>').join('') +
                    '<div class="wheel-spacer"></div></div></div></div>';

            showPicker();

            [['timeHH', defH], ['timeMM', defM]].forEach(([colId, defIdx]) => {
                const vp = body.querySelector('.wheel-viewport[data-col="' + colId + '"]');
                vp._items = Array.from(vp.querySelectorAll('.wheel-item'));
                vp._activeIdx = null;
                vp._initDone = false;
                vp.scrollTop = defIdx * WHEEL_ITEM_H;
                refreshWheelActive(vp);
                setTimeout(() => { vp._initDone = true; }, 80);
            });
        }

        window._gfsOpenTimeWheel = openTimeWheel;

        function setVitalValue(id, val) {
            const inp = el(id);
            if (!inp) return;
            inp.value = val;
            inp.dispatchEvent(new Event('input', { bubbles: true }));
        }

        function openHstixWheel() {
            clearTimeout(wheelAutoCloseTimer);
            const inp = el('hstixInput');
            const curStr = inp ? inp.value.trim() : '';
            let defInt = 5;
            let defDec = 6;
            if (curStr !== '' && !isNaN(Number(curStr))) {
                const parts = Number(curStr).toFixed(1).split('.');
                defInt = Math.min(35, Math.max(0, Number(parts[0])));
                defDec = Math.min(9, Math.max(0, Number(parts[1])));
            }

            pickerState = {
                mode: 'wheel',
                key: 'hstix',
                colsCount: 2,
                touchedCols: new Set()
            };
            if (el('pickerDoneBtn')) el('pickerDoneBtn').style.visibility = '';
            el('pickerTitle').innerText = "H'stix (mmol/L)";
            el('pickerHint').innerText = 'Scroll whole number & 0.1 decimal — tap Done to apply';

            const ints = Array.from({ length: 36 }, (_, i) => String(i));
            const decs = Array.from({ length: 10 }, (_, i) => '.' + i);

            const body = el('pickerBody');
            body.className = 'picker-body wheel-columns';
            body.innerHTML =
                '<div class="wheel-col"><div class="wheel-col-label">MMOL/L</div>' +
                    '<div class="wheel-frame"><div class="wheel-band"></div>' +
                    '<div class="wheel-viewport" data-col="hstixInt"><div class="wheel-spacer"></div>' +
                    ints.map((v, i) => '<div class="wheel-item' + ((Number(v) < 4 || Number(v) > 8) ? ' warn' : '') + '" data-action="wheel-tap" data-idx="' + i + '" data-v="' + v + '">' + v + '</div>').join('') +
                    '<div class="wheel-spacer"></div></div></div></div>' +
                '<div class="wheel-col"><div class="wheel-col-label">0.1 DECIMAL</div>' +
                    '<div class="wheel-frame"><div class="wheel-band"></div>' +
                    '<div class="wheel-viewport" data-col="hstixDec"><div class="wheel-spacer"></div>' +
                    decs.map((v, i) => '<div class="wheel-item" data-action="wheel-tap" data-idx="' + i + '" data-v="' + v + '">' + v + '</div>').join('') +
                    '<div class="wheel-spacer"></div></div></div></div>';

            showPicker();

            [['hstixInt', defInt], ['hstixDec', defDec]].forEach(([colId, defIdx]) => {
                const vp = body.querySelector('.wheel-viewport[data-col="' + colId + '"]');
                vp._items = Array.from(vp.querySelectorAll('.wheel-item'));
                vp._activeIdx = null;
                vp._initDone = false;
                vp.scrollTop = defIdx * WHEEL_ITEM_H;
                refreshWheelActive(vp);
                setTimeout(() => { vp._initDone = true; }, 80);
            });
        }

        function commitPicker() {
            clearTimeout(wheelAutoCloseTimer);
            if (pickerState && pickerState.mode === 'wheel') {
                if (pickerState.key === 'hstix') {
                    const vpI = el('pickerBody').querySelector('.wheel-viewport[data-col="hstixInt"]');
                    const vpD = el('pickerBody').querySelector('.wheel-viewport[data-col="hstixDec"]');
                    if (vpI && vpD && vpI._items && vpD._items) {
                        const intPart = vpI._items[wheelIndexOf(vpI)].getAttribute('data-v');
                        const decPart = vpD._items[wheelIndexOf(vpD)].getAttribute('data-v');
                        setVitalValue('hstixInput', intPart + decPart);
                    }
                    closePicker();
                    return;
                }
                if (pickerState.key === 'time') {
                    const vpH = el('pickerBody').querySelector('.wheel-viewport[data-col="timeHH"]');
                    const vpM = el('pickerBody').querySelector('.wheel-viewport[data-col="timeMM"]');
                    if (vpH && vpM && vpH._items && vpM._items) {
                        const hh = vpH._items[wheelIndexOf(vpH)].getAttribute('data-v');
                        const mm = vpM._items[wheelIndexOf(vpM)].getAttribute('data-v');
                        const timeVal = hh + ':' + mm;
                        if (typeof pickerState.customCallback === 'function') {
                            pickerState.customCallback(timeVal);
                        } else if (pickerState.targetInputId) {
                            setVitalValue(pickerState.targetInputId, timeVal);
                        }
                    }
                    closePicker();
                    return;
                }
                const cfg = WHEEL_CONFIG[pickerState.key];
                const picked = {};
                cfg.cols.forEach((col) => {
                    const vp = el('pickerBody').querySelector('.wheel-viewport[data-col="' + col.id + '"]');
                    if (vp && vp._items) picked[col.id] = vp._items[wheelIndexOf(vp)].getAttribute('data-v');
                });
                if (pickerState.key === 'bp' && Number(picked.sys) <= Number(picked.dia)) {
                    showToast('Systolic must be higher than diastolic.', true);
                    return;
                }
                Object.keys(picked).forEach((id) => setVitalValue(id, picked[id]));
            }
            closePicker();
        }

        function clearPicker() {
            clearTimeout(wheelAutoCloseTimer);
            if (!pickerState) return;
            if (pickerState.mode === 'wheel') {
                if (pickerState.key === 'hstix') {
                    setVitalValue('hstixInput', '');
                    closePicker();
                    return;
                }
                if (pickerState.key === 'time') {
                    if (typeof pickerState.customCallback === 'function') {
                        pickerState.customCallback('');
                    } else if (pickerState.targetInputId) {
                        setVitalValue(pickerState.targetInputId, '');
                    }
                    closePicker();
                    return;
                }
                WHEEL_CONFIG[pickerState.key].cols.forEach((col) => setVitalValue(col.id, ''));
                closePicker();
            } else {
                ui[QUALITY_CONFIG[pickerState.key].stateKey] = [];
                renderQualitySheet();
                updateQualityButtons();
            }
        }

        function resetVitalsForm() {
            ['vitalTime', 'sys', 'dia', 'hr', 'spo2', 'rr', 'gcsCustomInput'].forEach((id) => {
                el(id).value = '';
            });
            el('o2Equip').value = 'Room Air (RA)';
            syncO2FlowDropdown('Room Air (RA)', '');

            ui.selectedAvpu = '';
            ui.airwayPatent = '';
            ui.airwayAdjunct = '';
            ui.airwayAdjunctSize = '';
            ui.gcsEye = null;
            ui.gcsVerbal = null;
            ui.gcsMotor = null;
            ui.gcsPickedInSession = { E: false, V: false, M: false };
            ui.pupilLSize = null;
            ui.pupilLReact = '';
            ui.pupilRSize = null;
            ui.pupilRReact = '';
            ui.editingVitalsIdx = null;

            document.querySelectorAll('#pupilQuickPresets .preset-btn').forEach((b) => b.classList.remove('selected'));
            updateAvpuUI();
            updateAirwayUI();
            updateGcsUI();
            updatePupilsUI();
            updateLiveMapUI();

            ui.pulseQual = [];
            ui.breathQual = [];
            ui.perfusionQual = [];
            updateQualityButtons();

            el('editBanner').classList.add('hidden');
            el('btnCancelVitalsInline').classList.add('hidden');
            el('btnSubmitVitals').innerHTML = '<span>➕ Add Vital Signs to Flowsheet</span>';
            updateCopyLastVitalsBtn();
        }

        function updateCopyLastVitalsBtn() {
            const btn = el('btnCopyLastVitals');
            if (!btn) return;
            const canCopy = state.rowsData.length > 0 && ui.editingVitalsIdx === null;
            btn.classList.toggle('hidden', !canCopy);
            if (canCopy) {
                const last = state.rowsData[state.rowsData.length - 1];
                btn.innerText = last && last.time ? ('📋 Copy Last (' + last.time + ')') : '📋 Copy Last';
            }
        }

        function copyLastVitalsToForm() {
            if (!state.rowsData.length) return;
            const r = state.rowsData[state.rowsData.length - 1];
            ui.editingVitalsIdx = null;
            el('vitalTime').value = '';
            el('sys').value = r.sysRaw !== undefined ? r.sysRaw : '';
            el('dia').value = r.diaRaw !== undefined ? r.diaRaw : '';
            el('hr').value = r.hrNum !== null && r.hrNum !== undefined ? String(r.hrNum) : '';
            el('spo2').value = r.spo2Num !== null && r.spo2Num !== undefined ? String(r.spo2Num) : '';

            const parsedO2 = parseStoredO2(r);
            el('o2Equip').value = parsedO2.equip;
            syncO2FlowDropdown(parsedO2.equip, parsedO2.flow);

            el('rr').value = (r.rr && r.rr !== '-') ? r.rr : '';

            ui.selectedAvpu = (r.avpu && r.avpu !== '-') ? r.avpu : '';
            ui.airwayPatent = r.airwayPatent || '';
            ui.airwayAdjunct = r.airwayAdjunct || '';
            ui.airwayAdjunctSize = r.airwayAdjunctSize || '';
            ui.gcsEye = r.gcsEye !== undefined ? r.gcsEye : null;
            ui.gcsVerbal = r.gcsVerbal !== undefined ? r.gcsVerbal : null;
            ui.gcsMotor = r.gcsMotor !== undefined ? r.gcsMotor : null;
            ui.gcsPickedInSession = { E: false, V: false, M: false };
            el('gcsCustomInput').value = r.gcsCustom || '';

            ui.pulseQual = Array.isArray(r.hrQual) ? r.hrQual.slice() : [];
            ui.breathQual = Array.isArray(r.rrQual) ? r.rrQual.slice() : [];
            ui.perfusionQual = Array.isArray(r.perfQual) ? r.perfQual.slice() : [];
            updateQualityButtons();

            updateAvpuUI();
            updateAirwayUI();
            updateGcsUI();
            updateCopyLastVitalsBtn();
            showToast('Copied vitals from ' + (r.time || 'last set') + ' — adjust & tap Log');
        }

        function submitVitalsRow() {
            const timeRaw = el('vitalTime').value.trim();
            const sys = el('sys').value.trim();
            const dia = el('dia').value.trim();
            const hr = el('hr').value.trim();
            const spo2 = el('spo2').value.trim();
            const rr = el('rr').value.trim();
            const o2Equip = el('o2Equip').value || 'Room Air (RA)';
            const o2Flow = el('o2Flow').disabled ? '' : (el('o2Flow').value || '');
            const o2Combined = formatO2Combined(o2Equip, o2Flow);
            const gcsCustom = el('gcsCustomInput').value.trim();

            const hasGcs = gcsCustom !== '' || ui.gcsEye !== null || ui.gcsVerbal !== null || ui.gcsMotor !== null;
            const pupilStr = formatPupilSummary();

            if (!sys && !dia && !hr && !spo2 && !rr && !ui.selectedAvpu && !ui.airwayPatent && !hasGcs && !pupilStr
                && ui.pulseQual.length === 0 && ui.breathQual.length === 0 && ui.perfusionQual.length === 0) {
                showToast('Please enter or select at least one vital sign.', true);
                return;
            }

            let timeStr = nowHHMM();
            if (timeRaw !== '') {
                const fmt = formatFourDigitTime(timeRaw);
                if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(fmt)) {
                    showToast('Invalid time format. Use HH:MM (e.g. 1425).', true);
                    return;
                }
                timeStr = fmt;
            }

            const sysNum = sys !== '' ? Number(sys) : null;
            const diaNum = dia !== '' ? Number(dia) : null;
            const hrNum = hr !== '' ? Number(hr) : null;
            const spo2Num = spo2 !== '' ? Number(spo2) : null;

            let mapVal = '-';
            if (sysNum !== null && diaNum !== null) {
                mapVal = String(Math.round(diaNum + (sysNum - diaNum) / 3));
            }
            const bpRaw = (sys !== '' ? sys : '-') + '/' + (dia !== '' ? dia : '-');
            const bpDisplay = (sys === '' && dia === '') ? '-' : (mapVal !== '-' ? bpRaw + ' (' + mapVal + ')' : bpRaw);

            let gcsTotal = null;
            let gcsDisplay = '-';
            if (gcsCustom !== '') {
                gcsDisplay = gcsCustom;
                const p = Number(gcsCustom);
                if (!isNaN(p) && p > 0) gcsTotal = p;
            } else if (ui.gcsEye !== null && ui.gcsVerbal !== null && ui.gcsMotor !== null) {
                gcsTotal = ui.gcsEye + ui.gcsVerbal + ui.gcsMotor;
                gcsDisplay = gcsTotal + '/15 (E' + ui.gcsEye + ' V' + ui.gcsVerbal + ' M' + ui.gcsMotor + ')';
            } else if (ui.gcsEye !== null || ui.gcsVerbal !== null || ui.gcsMotor !== null) {
                gcsDisplay = (ui.gcsEye !== null ? 'E' + ui.gcsEye : 'E–') + ' ' +
                             (ui.gcsVerbal !== null ? 'V' + ui.gcsVerbal : 'V–') + ' ' +
                             (ui.gcsMotor !== null ? 'M' + ui.gcsMotor : 'M–');
            }

            let airwayDisplay = '-';
            if (ui.airwayPatent === 'Yes') {
                airwayDisplay = 'Patent (Yes)';
            } else if (ui.airwayPatent === 'No') {
                if (ui.airwayAdjunct === 'I-Gel' && ui.airwayAdjunctSize) {
                    airwayDisplay = 'No (I-Gel Size ' + ui.airwayAdjunctSize + ')';
                } else {
                    airwayDisplay = ui.airwayAdjunct ? ('No (' + ui.airwayAdjunct + ')') : 'No';
                }
            }

            const row = {
                time: timeStr,
                avpu: ui.selectedAvpu || '-',
                airwayPatent: ui.airwayPatent || '',
                airwayAdjunct: ui.airwayAdjunct || '',
                airwayAdjunctSize: ui.airwayAdjunct === 'I-Gel' ? (ui.airwayAdjunctSize || '') : '',
                airwayDisplay: airwayDisplay,
                gcsEye: ui.gcsEye,
                gcsVerbal: ui.gcsVerbal,
                gcsMotor: ui.gcsMotor,
                gcsCustom: gcsCustom,
                gcsTotal: gcsTotal,
                gcsDisplay: gcsDisplay,
                pupilLSize: ui.pupilLSize,
                pupilLReact: ui.pupilLReact,
                pupilRSize: ui.pupilRSize,
                pupilRReact: ui.pupilRReact,
                pupilSummary: pupilStr,
                sysRaw: sys,
                diaRaw: dia,
                bpDisplay: bpDisplay,
                sysNum: sysNum,
                hr: hr !== '' ? hr : '-',
                hrNum: hrNum,
                hrQual: orderedQual('pulse', ui.pulseQual),
                rrQual: orderedQual('breath', ui.breathQual),
                perfQual: orderedQual('perfusion', ui.perfusionQual),
                spo2: spo2 !== '' ? spo2 + '%' : '-',
                spo2Num: spo2Num,
                o2Equip: o2Equip,
                o2Flow: o2Flow,
                o2: o2Combined,
                rr: rr !== '' ? rr : '-',
                temp: '',
                tempRoute: '',
                tempNum: null
            };

            const wasEdit = ui.editingVitalsIdx;
            if (wasEdit !== null && wasEdit >= 0 && wasEdit < state.rowsData.length) {
                state.rowsData[wasEdit] = row;
            } else {
                state.rowsData.push(row);
            }

            dismissUndoBanner();
            resetVitalsForm();
            flushReportRender();
            flushSave(true);
            showToast(wasEdit !== null ? 'Vital signs updated' : 'Vitals logged at ' + timeStr);
        }

        function startEditVitalsRow(idx) {
            if (idx < 0 || idx >= state.rowsData.length) return;
            const r = state.rowsData[idx];
            ui.editingVitalsIdx = idx;

            el('vitalTime').value = r.time || '';
            el('sys').value = r.sysRaw !== undefined ? r.sysRaw : '';
            el('dia').value = r.diaRaw !== undefined ? r.diaRaw : '';
            el('hr').value = r.hrNum !== null && r.hrNum !== undefined ? String(r.hrNum) : '';
            el('spo2').value = r.spo2Num !== null && r.spo2Num !== undefined ? String(r.spo2Num) : '';

            const parsedO2 = parseStoredO2(r);
            el('o2Equip').value = parsedO2.equip;
            syncO2FlowDropdown(parsedO2.equip, parsedO2.flow);

            el('rr').value = (r.rr && r.rr !== '-') ? r.rr : '';

            ui.selectedAvpu = (r.avpu && r.avpu !== '-') ? r.avpu : '';
            ui.airwayPatent = r.airwayPatent || '';
            ui.airwayAdjunct = r.airwayAdjunct || '';
            ui.airwayAdjunctSize = r.airwayAdjunctSize || '';
            ui.gcsEye = r.gcsEye !== undefined ? r.gcsEye : null;
            ui.gcsVerbal = r.gcsVerbal !== undefined ? r.gcsVerbal : null;
            ui.gcsMotor = r.gcsMotor !== undefined ? r.gcsMotor : null;
            ui.gcsPickedInSession = { E: false, V: false, M: false };
            el('gcsCustomInput').value = r.gcsCustom || '';

            ui.pupilLSize = r.pupilLSize !== undefined ? r.pupilLSize : null;
            ui.pupilLReact = r.pupilLReact || '';
            ui.pupilRSize = r.pupilRSize !== undefined ? r.pupilRSize : null;
            ui.pupilRReact = r.pupilRReact || '';

            ui.pulseQual = Array.isArray(r.hrQual) ? r.hrQual.slice() : [];
            ui.breathQual = Array.isArray(r.rrQual) ? r.rrQual.slice() : [];
            ui.perfusionQual = Array.isArray(r.perfQual) ? r.perfQual.slice() : [];
            updateQualityButtons();

            updateAvpuUI();
            updateAirwayUI();
            updateGcsUI();
            updatePupilsUI();
            updateLiveMapUI();

            el('editBannerText').innerText = '✏️ Editing Entry #' + (idx + 1) + ' (' + r.time + ')';
            el('editBanner').classList.remove('hidden');
            el('btnCancelVitalsInline').classList.remove('hidden');
            el('btnSubmitVitals').innerHTML = '<span>💾 Update Vital Signs</span>';

            setActivePartTab('part3', false);
            renderVitalsTable();
            updateCopyLastVitalsBtn();
            el('part3Section').scrollIntoView({ behavior: 'smooth', block: 'start' });
        }

        /* 9. PART 4 UI */
        function updateInterventionPanelsUI() {
            el('btnToggleAssessment').className = state.assessmentPanelOpen ? 'cat-toggle-btn active-assessment' : 'cat-toggle-btn';
            el('btnToggleTrauma').className = state.traumaPanelOpen ? 'cat-toggle-btn active-trauma' : 'cat-toggle-btn';
            el('btnToggleMedical').className = state.medicalPanelOpen ? 'cat-toggle-btn active-medical' : 'cat-toggle-btn';
            el('assessmentPanelDrawer').classList.toggle('hidden', !state.assessmentPanelOpen);
            el('traumaPanelDrawer').classList.toggle('hidden', !state.traumaPanelOpen);
            el('medicalPanelDrawer').classList.toggle('hidden', !state.medicalPanelOpen);
        }

        function formatInjuryListWithSubtypes(item) {
            return (item.injuries || []).map((raw) => {
                const base = stripDcapPrefix(raw);
                if (base === 'Fracture' && item.fractureType) {
                    return 'Fracture (' + item.fractureType + ')';
                }
                if (base === 'Amputation' && item.amputationType) {
                    return 'Amputation (' + item.amputationType + ')';
                }
                return base;
            }).join(', ');
        }

        function formatInjuryDetailsText(item) {
            const details = [];
            if (item.size) details.push('Size: ' + item.size);
            if (item.burnDepth) details.push('Depth: ' + item.burnDepth);
            if (item.impaledDesc) details.push('Object: ' + item.impaledDesc);
            if (item.note) details.push(item.note);
            return details.join('; ');
        }

        function updateInjuryDetailChipSelection() {
            ['injurySizeInput', 'injuryBurnDepthInput'].forEach((inpId) => {
                const inp = el(inpId);
                if (!inp) return;
                const val = inp.value.trim();
                document.querySelectorAll('[data-action="set-injury-detail-preset"][data-target="' + inpId + '"]').forEach((b) => {
                    b.classList.toggle('selected', b.getAttribute('data-val') === val);
                });
            });
            if (el('btnFracClosed')) el('btnFracClosed').className = ui.selectedFractureType === 'Closed' ? 'choice-btn active-priority' : 'choice-btn';
            if (el('btnFracOpen')) el('btnFracOpen').className = ui.selectedFractureType === 'Open' ? 'choice-btn active-priority' : 'choice-btn';
            if (el('btnAmpComplete')) el('btnAmpComplete').className = ui.selectedAmputationType === 'Complete' ? 'choice-btn active-priority' : 'choice-btn';
            if (el('btnAmpPartial')) el('btnAmpPartial').className = ui.selectedAmputationType === 'Partial / Incomplete' ? 'choice-btn active-priority' : 'choice-btn';
        }

        function updateContextSpecificInjuryFields() {
            const optBox = el('injuryOptBox');
            if (!optBox) return;
            const sel = ui.selectedDcaps;
            if (sel.length === 0) {
                optBox.classList.add('hidden');
                return;
            }
            optBox.classList.remove('hidden');

            const hasFracture = sel.includes('Fracture');
            const hasWound = sel.some((v) => ['Laceration', 'Abrasion', 'Avulsion', 'Penetration', 'Contusion'].includes(v));
            const hasBurn = sel.includes('Burn');
            const hasAmputation = sel.includes('Amputation');
            const hasImpaled = sel.includes('Impaled Object');

            if (!hasFracture) ui.selectedFractureType = '';
            if (!hasAmputation) ui.selectedAmputationType = '';

            if (el('optFractureGroup')) el('optFractureGroup').classList.toggle('hidden', !hasFracture);
            if (el('optWoundSizeGroup')) el('optWoundSizeGroup').classList.toggle('hidden', !hasWound);
            if (el('optBurnDepthGroup')) el('optBurnDepthGroup').classList.toggle('hidden', !hasBurn);
            if (el('optAmputationGroup')) el('optAmputationGroup').classList.toggle('hidden', !hasAmputation);
            if (el('optImpaledGroup')) el('optImpaledGroup').classList.toggle('hidden', !hasImpaled);
            updateInjuryDetailChipSelection();
        }

        function resetInjuryForm() {
            ui.editingInjuryIdx = null;
            ui.selectedInjuryZone = '';
            ui.selectedDcaps = [];
            ui.selectedFractureType = '';
            ui.selectedAmputationType = '';
            if (el('injurySizeInput')) el('injurySizeInput').value = '';
            if (el('injuryBurnDepthInput')) el('injuryBurnDepthInput').value = '';
            if (el('injuryImpaledInput')) el('injuryImpaledInput').value = '';
            if (el('injuryNoteInput')) el('injuryNoteInput').value = '';
            if (el('btnAddInjury')) el('btnAddInjury').innerHTML = '<span>➕ Add Injury</span>';
            if (el('btnCancelInjuryEdit')) el('btnCancelInjuryEdit').classList.add('hidden');
            updateInjuryDetailChipSelection();
            updateInjuryMappingUI();
        }

        function resetEquipForm() {
            ui.editingEquipIdx = null;
            ui.selectedEquips = [];
            ui.selectedEquipZone = '';
            if (el('equipTimeInput')) el('equipTimeInput').value = '';
            if (el('btnAddEquip')) el('btnAddEquip').innerHTML = '<span>➕ Add Equipment</span>';
            if (el('btnCancelEquipEdit')) el('btnCancelEquipEdit').classList.add('hidden');
            updateTraumaEquipUI();
        }

        function updateInjuryMappingUI() {
            renderInjuryBodyStage();
            const pill = el('injurySelectedPartPill');
            pill.innerText = 'Part: ' + (ui.selectedInjuryZone || 'None');
            pill.classList.toggle('injury-pill', Boolean(ui.selectedInjuryZone));

            const panel = el('dcapSelectorPanel');
            if (ui.selectedInjuryZone) {
                panel.classList.remove('hidden');
                el('dcapTargetPartName').innerText = ui.selectedInjuryZone;
            } else {
                panel.classList.add('hidden');
            }
            document.querySelectorAll('#dcapChipsGrid .dcap-chip-btn').forEach((btn) => {
                btn.classList.toggle('selected', ui.selectedDcaps.includes(btn.getAttribute('data-val')));
            });
            updateContextSpecificInjuryFields();
        }

        function renderInjuryMiniList() {
            const box = el('injuryMiniList');
            if (state.injuryItems.length === 0) {
                box.innerHTML = '';
                return;
            }
            box.innerHTML = state.injuryItems.map((item, idx) => {
                const clean = formatInjuryListWithSubtypes(item);
                const extra = formatInjuryDetailsText(item);
                return '<div class="logged-mini-item">' +
                    '<div><strong style="color:#fda4af;">' + escapeHtml(item.part) + ':</strong> ' + escapeHtml(clean) +
                    (extra ? '<span style="color:#94a3b8;"> (' + escapeHtml(extra) + ')</span>' : '') + '</div>' +
                    '<div style="white-space:nowrap;">' +
                        '<button type="button" data-action="edit-injury" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                        '<button type="button" data-action="del-injury" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                    '</div>' +
                '</div>';
            }).join('');
        }

        function updateTraumaEquipUI() {
            document.querySelectorAll('#traumaEquipPresets .preset-btn').forEach((btn) => {
                btn.classList.toggle('selected', ui.selectedEquips.includes(btn.getAttribute('data-val')));
            });
            const onlyVacuumMattress = ui.selectedEquips.length > 0 && ui.selectedEquips.every((eq) => NO_SITE_EQUIPMENT.includes(eq));
            if (onlyVacuumMattress) {
                ui.selectedEquipZone = '';
                el('noSiteEquipName').innerText = 'Vacuum Mattress';
                el('noSiteNeededNote').classList.remove('hidden');
                el('equipBodyDiagramContainer').classList.add('hidden');
            } else {
                el('noSiteNeededNote').classList.add('hidden');
                el('equipBodyDiagramContainer').classList.remove('hidden');
            }
            el('equipSelectedSitePill').innerText = 'Location: ' + (ui.selectedEquipZone || 'None');
            const qRow = el('equipInjuredSiteQuickRow');
            if (qRow) {
                const uniqueInjured = Array.from(new Set(state.injuryItems.map((it) => it.part).filter(Boolean)));
                if (!onlyVacuumMattress && uniqueInjured.length > 0) {
                    qRow.classList.remove('hidden');
                    qRow.innerHTML = '<span style="font-size:0.68rem;color:#94a3b8;align-self:center;margin-right:2px;">Injured sites:</span>' +
                        uniqueInjured.map((site) =>
                            '<button type="button" data-action="select-equip-injured-site" data-val="' + escapeHtml(site) + '" class="mini-chip-btn' + (ui.selectedEquipZone === site ? ' selected' : '') + '">' + escapeHtml(site) + '</button>'
                        ).join('');
                } else {
                    qRow.classList.add('hidden');
                    qRow.innerHTML = '';
                }
            }
            renderEquipBodyStage();
        }

        function renderTraumaMiniList() {
            const box = el('traumaMiniList');
            if (state.traumaItems.length === 0) {
                box.innerHTML = '';
                return;
            }
            box.innerHTML = state.traumaItems.map((item, idx) => {
                return '<div class="logged-mini-item">' +
                    '<div><span style="font-family:var(--font-mono);font-weight:700;color:#67e8f9;">[' + escapeHtml(item.time) + ']</span> ' +
                    '<strong>' + escapeHtml(item.equipment) + '</strong>' +
                    '<span style="color:#94a3b8;"> • ' + escapeHtml(item.site) + '</span></div>' +
                    '<div style="white-space:nowrap;">' +
                        '<button type="button" data-action="edit-equip" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                        '<button type="button" data-action="del-equip" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                    '</div>' +
                '</div>';
            }).join('');
        }

        function updateHbDetailsUI() {
            const box = el('hbDetailsBox');
            if (!box) return;
            box.classList.toggle('hidden', ui.selectedDrugKey !== 'hb');
            box.querySelectorAll('#hbGaugeGrid .color-size-btn').forEach((btn) => {
                btn.classList.toggle('selected', btn.getAttribute('data-val') === ui.hbGauge);
            });
            box.querySelectorAll('#hbSiteGrid .choice-btn').forEach((btn) => {
                btn.classList.toggle('active', btn.getAttribute('data-val') === ui.hbSite);
            });
        }

        function syncHbDoseInput() {
            const combined = [ui.hbGauge, ui.hbSite].filter(Boolean).join(' · ');
            el('drugDoseInput').value = combined || 'Set HB only';
        }

        function selectAcmoDrug(key) {
            const drug = ACMO_DRUGS[key];
            if (!drug) return;
            ui.selectedDrugKey = key;

            document.querySelectorAll('#acmoDrugPresets .preset-btn').forEach((btn) => {
                btn.classList.toggle('selected', btn.getAttribute('data-val') === key);
            });

            const pedi = getPediatricParams();
            let defaultDose = drug.doses[0] || '';
            if (pedi) {
                const childDose = drug.doses.find((d) => /^child/i.test(d));
                if (childDose) defaultDose = childDose;
            }
            if (key === 'jext' && pedi && pedi.weightKg < 30) {
                showToast('Jext® 300 mcg contraindicated under 30 kg (~' + pedi.weightKg + ' kg)', true);
            }

            el('drugNameInput').value = drug.name;
            setDrugRouteUI(drug.route);

            const chips = el('drugDosePresetChips');
            if (key === 'hb') {
                ui.hbGauge = '';
                ui.hbSite = '';
                chips.innerHTML = '';
                chips.classList.add('hidden');
                updateHbDetailsUI();
                syncHbDoseInput();
            } else {
                ui.hbGauge = '';
                ui.hbSite = '';
                updateHbDetailsUI();
                el('drugDoseInput').value = defaultDose;
                chips.innerHTML = drug.doses.map((d) =>
                    '<button type="button" data-action="set-dose-preset" data-val="' + escapeHtml(d) + '" class="preset-btn' + (d === defaultDose ? ' selected' : '') + '">' + escapeHtml(d) + '</button>'
                ).join('');
                chips.classList.remove('hidden');
            }
        }

        function setDrugRouteUI(route) {
            el('drugRouteInput').value = route || '';
            document.querySelectorAll('#drugRouteButtons .preset-btn').forEach((btn) => {
                btn.classList.toggle('selected', btn.getAttribute('data-val') === route);
            });
        }

        function resetDrugForm() {
            ui.selectedDrugKey = '';
            ui.editingDrugIdx = null;
            ui.hbGauge = '';
            ui.hbSite = '';
            el('drugNameInput').value = '';
            el('drugDoseInput').value = '';
            el('drugRouteInput').value = '';
            el('drugTimeInput').value = '';
            document.querySelectorAll('#acmoDrugPresets .preset-btn, #drugRouteButtons .preset-btn').forEach((b) => b.classList.remove('selected'));
            el('drugDosePresetChips').innerHTML = '';
            el('drugDosePresetChips').classList.add('hidden');
            updateHbDetailsUI();

            el('btnAddDrug').innerHTML = '<span>➕ Add Drug</span>';
            el('btnCancelDrugEdit').classList.add('hidden');
        }

        function renderDrugMiniList() {
            const box = el('drugMiniList');
            if (state.drugItems.length === 0) {
                box.innerHTML = '';
                return;
            }
            box.innerHTML = state.drugItems.map((item, idx) => {
                return '<div class="logged-mini-item">' +
                    '<div><span style="font-family:var(--font-mono);font-weight:700;color:#6ee7b7;">[' + escapeHtml(item.time) + ']</span> ' +
                    '<strong>' + escapeHtml(item.name) + '</strong>' +
                    '<span style="color:#94a3b8;"> • ' + escapeHtml(item.dose) + ' (' + escapeHtml(item.route) + ')</span></div>' +
                    '<div style="white-space:nowrap;">' +
                        '<button type="button" data-action="edit-drug" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                        '<button type="button" data-action="del-drug" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                    '</div>' +
                '</div>';
            }).join('');
        }

        /* 10. REPORT RENDERERS */
        function renderReportHeaderAndCase() {
            const badge = el('displayMissionBadge');
            badge.innerText = state.missionType;
            badge.style.backgroundColor = state.missionType === 'CASEVAC' ? '#155e75' : '#b45309';

            const catBadge = el('displayCategoryBadge');
            const catSpacer = el('displayCategorySpacer');
            if (state.missionType === 'CASEVAC' && state.casevacCategory) {
                catBadge.innerText = state.casevacCategory;
                catBadge.style.backgroundColor = '#b91c1c';
                catBadge.classList.remove('hidden');
                catSpacer.classList.remove('hidden');
            } else if (state.missionType === 'SAR' && state.sarNature) {
                catBadge.innerText = state.sarNature;
                catBadge.style.backgroundColor = '#d97706';
                catBadge.classList.remove('hidden');
                catSpacer.classList.remove('hidden');
            } else {
                catBadge.classList.add('hidden');
                catSpacer.classList.add('hidden');
            }

            el('repCalloutTime').innerText = state.calloutTime || '—';
            el('repLocation').innerText = state.calloutLocation || '—';
            el('repContactTime').innerText = state.patientContactTime || '—';
            el('repOnboardTime').innerText = state.patientOnboardTime || '—';
            el('repSex').innerText = state.patientSex || '—';
            el('repAge').innerText = state.patientAge ? (state.patientAge + ' yrs') : '—';
            el('repAllergy').innerText = state.allergyStatus || '—';
            el('repComplaint').innerText = state.chiefComplaint || '—';
            el('repSummary').innerText = state.caseSummary || '—';
            el('repHandoverTime').innerText = state.patientHandoverTime || '—';
            el('repHandoverParty').innerText = formatHandoverPartyDisplay() || '—';
        }

        function renderBlsReport() {
            const sec = el('reportBlsSection');
            const sumGrid = el('reportBlsSummaryGrid');
            const tbody = el('reportBlsBody');
            const rep = (window.ArrestMode && typeof window.ArrestMode.getReport === 'function')
                ? window.ArrestMode.getReport()
                : null;
            const events = rep && Array.isArray(rep.events) ? rep.events : [];

            if (events.length === 0) {
                sec.classList.add('hidden');
                if (sumGrid) { sumGrid.classList.add('hidden'); sumGrid.innerHTML = ''; }
                tbody.innerHTML = '';
                return;
            }
            sec.classList.remove('hidden');

            if (rep && rep.summary && events.length > 0 && sumGrid) {
                const s = rep.summary;
                const pre = rep.pre || {};
                const preParts = [];
                if (pre.witnessedCollapse) preParts.push('Witnessed: ' + pre.witnessedCollapse.toUpperCase());
                if (pre.bystanderCpr) preParts.push('Bystander CPR: ' + pre.bystanderCpr.toUpperCase());
                if (pre.estimatedCollapseTime) preParts.push('Est. Collapse: ' + pre.estimatedCollapseTime);
                if (s.collapseToCprStart) preParts.push('Collapse→CPR: ' + s.collapseToCprStart);

                sumGrid.innerHTML =
                    '<div><span class="bls-sum-lbl">CPR Start:</span> ' + escapeHtml(s.cprStart || '—') + '</div>' +
                    '<div><span class="bls-sum-lbl">Pads Attached:</span> ' + escapeHtml(s.padsAttached || '—') + '</div>' +
                    '<div><span class="bls-sum-lbl">1st Shock:</span> ' + escapeHtml(s.firstShock || '—') + (s.timeToFirstShock ? ' (' + escapeHtml(s.timeToFirstShock) + ')' : '') + '</div>' +
                    '<div><span class="bls-sum-lbl">Total Shocks:</span> ' + escapeHtml(String(s.totalShocks || 0)) + (s.totalShocks > 0 ? ' (' + Array.from({length: s.totalShocks}, (_, i) => i === 0 ? '200J' : (i === 1 ? '300J' : '360J')).join('→') + ')' : '') + '</div>' +
                    '<div><span class="bls-sum-lbl">Adrenaline:</span> ' + escapeHtml(String(s.totalAdrenaline || 0)) + (s.firstAdrenaline ? ' (1st ' + escapeHtml(s.firstAdrenaline) + ')' : '') + '</div>' +
                    '<div><span class="bls-sum-lbl">Total CPR:</span> ' + escapeHtml(s.totalCprDuration || '00:00') + ' (' + escapeHtml(String(s.cycles || 0)) + ' cyc)</div>' +
                    '<div><span class="bls-sum-lbl">Ratio:</span> ' + escapeHtml(s.activeRatio || '30:2') + '</div>' +
                    '<div><span class="bls-sum-lbl">Airway:</span> ' + escapeHtml(s.airway || 'None') + '</div>' +
                    '<div><span class="bls-sum-lbl">Ventilation:</span> ' + escapeHtml(s.ventilation || 'Not set') + '</div>' +
                    '<div><span class="bls-sum-lbl">ROSC:</span> ' + escapeHtml((s.roscTimes && s.roscTimes.length) ? s.roscTimes.join(', ') : '—') + '</div>' +
                    '<div><span class="bls-sum-lbl">Re-arrest:</span> ' + escapeHtml((s.rearrestTimes && s.rearrestTimes.length) ? s.rearrestTimes.join(', ') : '—') + '</div>' +
                    '<div><span class="bls-sum-lbl">Status:</span> ' + escapeHtml((s.status || 'idle').toUpperCase()) + '</div>';
                sumGrid.classList.remove('hidden');
            } else if (sumGrid) {
                sumGrid.classList.add('hidden');
                sumGrid.innerHTML = '';
            }

            const tracks = (rep && Array.isArray(rep.tracks)) ? rep.tracks : [];
            if (events.length === 0) {
                tbody.innerHTML = '<tr><td colspan="3" style="text-align:center;color:#94a3b8;font-style:italic;">No BLS events recorded yet.</td></tr>';
            } else {
                let rowsHtml = '';
                tracks.forEach((tr) => {
                    const metaPill = tr.metaText ? ' <span class="bls-track-meta-pill">' + escapeHtml(tr.metaText) + '</span>' : '';
                    if (tr.mainEvent) {
                        const m = tr.mainEvent;
                        const isShockAdv = m.event.indexOf('Shock advised') !== -1;
                        const mNote = [m.note, m.edited ? '[time edited]' : ''].filter(Boolean).join(' ');
                        rowsHtml += '<tr class="bls-track-hdr-row">' +
                            '<td style="font-family:var(--font-mono);font-weight:800;">' + escapeHtml(m.time) + '</td>' +
                            '<td class="' + (isShockAdv ? 'clinical-alert' : '') + '">[' + escapeHtml(tr.title) + '] ' + escapeHtml(m.event) + metaPill + '</td>' +
                            '<td>' + escapeHtml(mNote || '—') + '</td>' +
                        '</tr>';
                    } else {
                        rowsHtml += '<tr class="bls-track-hdr-row">' +
                            '<td style="font-family:var(--font-mono);font-weight:800;">' + escapeHtml(tr.items.length ? tr.items[0].time : '—') + '</td>' +
                            '<td colspan="2">[' + escapeHtml(tr.title) + ']' + metaPill + '</td>' +
                        '</tr>';
                    }
                    tr.items.forEach((ev) => {
                        const isAlert = ev.type === 'shock' || ev.type === 'rearrest';
                        const isRosc = ev.type === 'rosc';
                        const cls = isAlert ? 'clinical-alert' : '';
                        const style = isRosc ? 'color:#047857;font-weight:800;' : (isAlert ? '' : 'font-weight:600;');
                        const noteText = [ev.note, ev.edited ? '[time edited]' : ''].filter(Boolean).join(' ');
                        rowsHtml += '<tr class="bls-track-sub-row">' +
                            '<td style="font-family:var(--font-mono);font-weight:700;">↳ ' + escapeHtml(ev.time) + '</td>' +
                            '<td class="' + cls + '" style="' + style + '">' + escapeHtml(ev.event) + '</td>' +
                            '<td>' + escapeHtml(noteText || '—') + '</td>' +
                        '</tr>';
                    });
                });
                tbody.innerHTML = rowsHtml;
            }
        }

        function renderAssessmentReport() {
            const sec = el('reportAssessmentSection');
            const box = el('reportAssessmentSectionsContainer');
            if (!sec || !box) return;

            if (!state.assessmentPanelOpen && state.assessmentItems.length === 0) {
                sec.classList.add('hidden');
                box.innerHTML = '';
                return;
            }
            sec.classList.remove('hidden');

            const pupilEntries = [];
            const painEntries = [];
            const hstixEntries = [];
            const tempEntries = [];

            state.assessmentItems.forEach((it, idx) => {
                if (it.pupils && it.pupils.trim() !== '') pupilEntries.push({ it, idx });
                if ((it.painScore !== null && it.painScore !== undefined && it.painScore !== '') || formatLopqrstText(it.lopqrst)) painEntries.push({ it, idx });
                if (it.hstix && it.hstix.trim() !== '') hstixEntries.push({ it, idx });
                if (it.temp && it.temp.trim() !== '') tempEntries.push({ it, idx });
            });

            if (pupilEntries.length === 0 && painEntries.length === 0 && hstixEntries.length === 0 && tempEntries.length === 0) {
                box.innerHTML = '<div style="text-align:center;color:#94a3b8;font-style:italic;font-size:0.74rem;padding:6px;">No patient assessment recorded yet.</div>';
                return;
            }

            let htmlOut = '';

            if (pupilEntries.length > 0) {
                const rows = pupilEntries.map(({ it, idx }) => {
                    const rowCls = ui.editingAssessmentIdx === idx ? ' class="editing-active-row"' : '';
                    return '<tr' + rowCls + '>' +
                        '<td style="font-family:var(--font-mono);font-weight:700;width:62px;">' + escapeHtml(it.time) + '</td>' +
                        '<td style="font-weight:600;">' + escapeHtml(it.pupils) + '</td>' +
                        '<td style="width:82px;text-align:center;white-space:nowrap;" class="action-col">' +
                            '<button type="button" data-action="edit-assessment" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                            '<button type="button" data-action="del-assessment" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                        '</td>' +
                    '</tr>';
                }).join('');
                htmlOut += '<div style="margin-bottom:8px;">' +
                    '<div style="font-size:0.7rem;font-weight:800;color:#4338ca;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px;">Pupil Reaction</div>' +
                    '<table class="vitals-table" style="margin-bottom:0;"><thead><tr><th style="width:62px;">Time</th><th>Pupil Reaction</th><th style="width:82px;text-align:center;" class="action-col">Action</th></tr></thead><tbody>' + rows + '</tbody></table>' +
                '</div>';
            }

            if (painEntries.length > 0) {
                const rows = painEntries.map(({ it, idx }) => {
                    const rowCls = ui.editingAssessmentIdx === idx ? ' class="editing-active-row"' : '';
                    const hasScore = it.painScore !== null && it.painScore !== undefined && it.painScore !== '';
                    const pVal = hasScore ? Number(it.painScore) : null;
                    const pAbn = pVal !== null && pVal >= 7;
                    const sev = pVal === null ? '' : (pVal === 0 ? 'No Pain' : (pVal <= 3 ? 'Mild' : (pVal <= 6 ? 'Moderate' : 'Severe')));
                    const scoreStr = pVal !== null ? (pVal + ' / 10 (' + sev + ')') : '—';
                    const locStr = formatPainLocationText(it.lopqrst);
                    const opqStr = formatOpqrstOnlyText(it.lopqrst);
                    return '<tr' + rowCls + '>' +
                        '<td style="font-family:var(--font-mono);font-weight:700;width:62px;">' + escapeHtml(it.time) + '</td>' +
                        '<td><span style="font-weight:700;color:#0f172a;">' + escapeHtml(locStr || '—') + '</span>' +
                        (opqStr ? '<div style="font-size:0.68rem;color:#475569;margin-top:2px;">' + escapeHtml(opqStr) + '</div>' : '') + '</td>' +
                        '<td style="width:155px;"><span class="' + (pAbn ? 'clinical-alert' : '') + '" style="font-weight:700;">' + escapeHtml(scoreStr) + '</span></td>' +
                        '<td style="width:82px;text-align:center;white-space:nowrap;" class="action-col">' +
                            '<button type="button" data-action="edit-assessment" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                            '<button type="button" data-action="del-assessment" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                        '</td>' +
                    '</tr>';
                }).join('');
                htmlOut += '<div style="margin-bottom:8px;">' +
                    '<div style="font-size:0.7rem;font-weight:800;color:#4338ca;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px;">Pain Assessment (Location &amp; Score)</div>' +
                    '<table class="vitals-table" style="margin-bottom:0;"><thead><tr><th style="width:62px;">Time</th><th>Location of Pain</th><th style="width:155px;">Pain Score</th><th style="width:82px;text-align:center;" class="action-col">Action</th></tr></thead><tbody>' + rows + '</tbody></table>' +
                '</div>';
            }

            if (hstixEntries.length > 0) {
                const rows = hstixEntries.map(({ it, idx }) => {
                    const rowCls = ui.editingAssessmentIdx === idx ? ' class="editing-active-row"' : '';
                    const num = !isNaN(Number(it.hstix)) ? Number(it.hstix) : null;
                    const hstixAbn = num !== null && (num < 4.0 || num > 8.0);
                    const hstixLabel = escapeHtml(it.hstix) + ' mmol/L' + (num !== null && num < 4.0 ? ' (Low)' : (num !== null && num > 8.0 ? ' (High)' : ''));
                    return '<tr' + rowCls + '>' +
                        '<td style="font-family:var(--font-mono);font-weight:700;width:62px;">' + escapeHtml(it.time) + '</td>' +
                        '<td class="' + (hstixAbn ? 'clinical-alert' : '') + '" style="font-weight:700;">' + hstixLabel + '</td>' +
                        '<td style="width:82px;text-align:center;white-space:nowrap;" class="action-col">' +
                            '<button type="button" data-action="edit-assessment" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                            '<button type="button" data-action="del-assessment" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                        '</td>' +
                    '</tr>';
                }).join('');
                htmlOut += '<div style="margin-bottom:8px;">' +
                    '<div style="font-size:0.7rem;font-weight:800;color:#4338ca;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px;">Blood Glucose (H\'stix)</div>' +
                    '<table class="vitals-table" style="margin-bottom:0;"><thead><tr><th style="width:62px;">Time</th><th>H\'stix (mmol/L)</th><th style="width:82px;text-align:center;" class="action-col">Action</th></tr></thead><tbody>' + rows + '</tbody></table>' +
                '</div>';
            }

            if (tempEntries.length > 0) {
                const rows = tempEntries.map(({ it, idx }) => {
                    const rowCls = ui.editingAssessmentIdx === idx ? ' class="editing-active-row"' : '';
                    const num = !isNaN(Number(it.temp)) ? Number(it.temp) : null;
                    const tempAbn = num !== null && (num < 35.0 || num > 38.5);
                    const tempLabel = escapeHtml(it.temp) + ' °C (' + escapeHtml(it.tempRoute || 'Tympanic') + ')' + (num !== null && num < 35.0 ? ' (Hypothermia)' : (num !== null && num > 38.5 ? ' (Fever)' : ''));
                    return '<tr' + rowCls + '>' +
                        '<td style="font-family:var(--font-mono);font-weight:700;width:62px;">' + escapeHtml(it.time) + '</td>' +
                        '<td class="' + (tempAbn ? 'clinical-alert' : '') + '" style="font-weight:700;">' + tempLabel + '</td>' +
                        '<td style="width:82px;text-align:center;white-space:nowrap;" class="action-col">' +
                            '<button type="button" data-action="edit-assessment" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                            '<button type="button" data-action="del-assessment" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                        '</td>' +
                    '</tr>';
                }).join('');
                htmlOut += '<div style="margin-bottom:0;">' +
                    '<div style="font-size:0.7rem;font-weight:800;color:#4338ca;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px;">Body Temperature</div>' +
                    '<table class="vitals-table" style="margin-bottom:0;"><thead><tr><th style="width:62px;">Time</th><th>Temperature &amp; Route</th><th style="width:82px;text-align:center;" class="action-col">Action</th></tr></thead><tbody>' + rows + '</tbody></table>' +
                '</div>';
            }

            box.innerHTML = htmlOut;
        }

        function renderVitalsTable() {
            const tbody = el('vitalsTableBody');
            if (state.rowsData.length === 0) {
                tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:14px;color:#94a3b8;font-style:italic;">No vital signs recorded yet.</td></tr>';
                return;
            }

            const pedi = getPediatricParams();
            const minSbp = pedi ? pedi.minSbp : 90;
            const minHr = pedi ? pedi.minHr : 50;
            const maxHr = pedi ? pedi.maxHr : 120;
            const minRr = pedi ? pedi.minRr : 10;
            const maxRr = pedi ? pedi.maxRr : 24;

            tbody.innerHTML = state.rowsData.map((r, idx) => {
                const bpAbn = r.sysNum !== null && r.sysNum < minSbp;
                const hrAbn = r.hrNum !== null && (r.hrNum > maxHr || r.hrNum < minHr);
                const spo2Abn = r.spo2Num !== null && r.spo2Num < 94;
                const neuroAbn = r.avpu === 'P' || r.avpu === 'U' || (r.gcsTotal !== null && r.gcsTotal <= 8);
                const airwayAbn = r.airwayPatent === 'No';
                const rrNum = (r.rr && r.rr !== '-' && !isNaN(Number(r.rr))) ? Number(r.rr) : null;
                const rrAbn = rrNum !== null && (rrNum < minRr || rrNum > maxRr);

                let neuroHtml = '<strong>' + escapeHtml(r.avpu || '-') + '</strong> | ' + escapeHtml(r.gcsDisplay || '-');
                if (r.pupilSummary) {
                    neuroHtml += '<div style="font-size:0.68rem;color:#475569;margin-top:2px;">Pupils: ' + escapeHtml(r.pupilSummary) + '</div>';
                }

                const airwayText = r.airwayDisplay || (r.airwayPatent === 'Yes' ? 'Patent (Yes)' : (r.airwayPatent === 'No' ? (r.airwayAdjunct ? 'No (' + r.airwayAdjunct + ')' : 'No') : '-'));
                const o2Label = r.o2Equip ? formatO2Combined(r.o2Equip, r.o2Flow) : (r.o2 || 'RA');
                const spo2Html = escapeHtml(r.spo2) + ' (' + escapeHtml(o2Label) + ')';
                const perfList = Array.isArray(r.perfQual) ? r.perfQual : [];
                const perfHtml = perfList.length
                    ? perfList.map((v) => '<span class="' + (qualIsAbn('perfusion', v) ? 'clinical-alert' : '') + '">' + escapeHtml(v) + '</span>').join(', ')
                    : '-';
                const rowCls = ui.editingVitalsIdx === idx ? ' class="editing-active-row"' : '';

                return '<tr' + rowCls + '>' +
                    '<td style="font-family:var(--font-mono);font-weight:700;">' + escapeHtml(r.time) + '</td>' +
                    '<td class="' + (neuroAbn ? 'clinical-alert' : '') + '">' + neuroHtml + '</td>' +
                    '<td class="' + (airwayAbn ? 'clinical-alert' : '') + '">' + escapeHtml(airwayText) + '</td>' +
                    '<td class="' + (bpAbn ? 'clinical-alert' : '') + '" style="font-weight:600;">' + escapeHtml(r.bpDisplay || '-') + '</td>' +
                    '<td class="' + (hrAbn ? 'clinical-alert' : '') + '">' + escapeHtml(r.hr) + qualHtml('pulse', r.hrQual) + '</td>' +
                    '<td style="font-size:0.69rem;font-weight:600;">' + perfHtml + '</td>' +
                    '<td class="' + (spo2Abn ? 'clinical-alert' : '') + '">' + spo2Html + '</td>' +
                    '<td class="' + (rrAbn ? 'clinical-alert' : '') + '">' + escapeHtml(r.rr) + qualHtml('breath', r.rrQual) + '</td>' +
                    '<td style="text-align:center;" class="action-col">' +
                        '<button type="button" data-action="edit-vitals" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                        '<button type="button" data-action="del-vitals" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                    '</td>' +
                '</tr>';
            }).join('');
        }

        function renderTraumaReport() {
            const sec = el('reportTraumaSection');
            const hasItems = state.injuryItems.length > 0 || state.traumaItems.length > 0;
            if (!state.traumaPanelOpen && !hasItems) {
                sec.classList.add('hidden');
                return;
            }
            sec.classList.remove('hidden');

            const injuredZones = state.injuryItems.map((it) => it.part);
            el('reportBodyDiagramBox').innerHTML = generateAlignedBodySvg('injury', injuredZones, true);

            const matchedEquipIndices = new Set();

            const injBlock = el('reportInjuriesBlock');
            if (state.injuryItems.length > 0) {
                injBlock.classList.remove('hidden');
                el('reportInjuriesList').innerHTML = state.injuryItems.map((it, idx) => {
                    const cleanList = formatInjuryListWithSubtypes(it);
                    const extra = formatInjuryDetailsText(it);
                    const rowBg = ui.editingInjuryIdx === idx ? ' style="background-color:#fef3c7;padding:4px 6px;border-radius:5px;"' : '';

                    const partNorm = (it.part || '').trim().toLowerCase();
                    const linkedEquips = [];
                    state.traumaItems.forEach((eq, eqIdx) => {
                        if ((eq.site || '').trim().toLowerCase() === partNorm) {
                            matchedEquipIndices.add(eqIdx);
                            linkedEquips.push({ eq, eqIdx });
                        }
                    });

                    const linkedHtml = linkedEquips.map(({ eq, eqIdx }) => {
                        const eqBg = ui.editingEquipIdx === eqIdx ? ' style="background-color:#fef3c7;"' : '';
                        return '<div class="report-linked-equip"' + eqBg + '>' +
                            '<div>↳ 🛡️ <strong>Equipment Applied:</strong> <span style="font-family:var(--font-mono);font-weight:700;">[' + escapeHtml(eq.time) + ']</span> ' + escapeHtml(eq.equipment) + '</div>' +
                            '<div style="white-space:nowrap;flex-shrink:0;" class="action-col">' +
                                '<button type="button" data-action="edit-equip" data-idx="' + eqIdx + '" class="edit-row-btn">Edit</button>' +
                                '<button type="button" data-action="del-equip" data-idx="' + eqIdx + '" class="del-row-btn">Del</button>' +
                            '</div>' +
                        '</div>';
                    }).join('');

                    return '<div class="report-injury-row"' + rowBg + '>' +
                        '<div style="flex:1;min-width:0;">' +
                            '<div>• <strong>' + escapeHtml(it.part) + ':</strong> ' + escapeHtml(cleanList) +
                            (extra ? ' <span style="color:#475569;font-style:italic;">(' + escapeHtml(extra) + ')</span>' : '') + '</div>' +
                            linkedHtml +
                        '</div>' +
                        '<div style="white-space:nowrap;flex-shrink:0;" class="action-col">' +
                            '<button type="button" data-action="edit-injury" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                            '<button type="button" data-action="del-injury" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                        '</div>' +
                    '</div>';
                }).join('');
            } else {
                injBlock.classList.add('hidden');
            }

            const generalEquips = [];
            state.traumaItems.forEach((it, idx) => {
                if (!matchedEquipIndices.has(idx)) generalEquips.push({ it, idx });
            });

            const eqBlock = el('reportEquipBlock');
            if (generalEquips.length > 0) {
                eqBlock.classList.remove('hidden');
                el('reportTraumaBody').innerHTML = generalEquips.map(({ it, idx }) => {
                    const rowCls = ui.editingEquipIdx === idx ? ' class="editing-active-row"' : '';
                    return '<tr' + rowCls + '>' +
                        '<td style="font-family:var(--font-mono);font-weight:700;">' + escapeHtml(it.time) + '</td>' +
                        '<td style="font-weight:700;">' + escapeHtml(it.equipment) + '</td>' +
                        '<td>' + escapeHtml(it.site) + '</td>' +
                        '<td style="text-align:center;white-space:nowrap;" class="action-col">' +
                            '<button type="button" data-action="edit-equip" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                            '<button type="button" data-action="del-equip" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                        '</td>' +
                    '</tr>';
                }).join('');
            } else {
                eqBlock.classList.add('hidden');
            }

            el('reportTraumaEmptyNote').classList.toggle('hidden', hasItems);
        }

        function renderMedicalReport() {
            const sec = el('reportMedicalSection');
            const tbody = el('reportMedicalBody');
            if (!state.medicalPanelOpen && state.drugItems.length === 0) {
                sec.classList.add('hidden');
                tbody.innerHTML = '';
                return;
            }
            sec.classList.remove('hidden');
            if (state.drugItems.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#94a3b8;font-style:italic;">No medications recorded yet.</td></tr>';
            } else {
                tbody.innerHTML = state.drugItems.map((it, idx) => {
                    const rowCls = ui.editingDrugIdx === idx ? ' class="editing-active-row"' : '';
                    return '<tr' + rowCls + '>' +
                        '<td style="font-family:var(--font-mono);font-weight:700;">' + escapeHtml(it.time) + '</td>' +
                        '<td style="font-weight:700;">' + escapeHtml(it.name) + '</td>' +
                        '<td>' + escapeHtml(it.dose) + '</td>' +
                        '<td>' + escapeHtml(it.route) + '</td>' +
                        '<td style="text-align:center;white-space:nowrap;" class="action-col">' +
                            '<button type="button" data-action="edit-drug" data-idx="' + idx + '" class="edit-row-btn">Edit</button>' +
                            '<button type="button" data-action="del-drug" data-idx="' + idx + '" class="del-row-btn">Del</button>' +
                        '</td>' +
                    '</tr>';
                }).join('');
            }
        }


        function buildAtmistData() {
            syncMetadataInputsToState();
            const pedi = getPediatricParams();
            const agePart = state.patientAge ? (state.patientAge + ' yrs' + (pedi ? ' (~' + pedi.weightKg + 'kg)' : '')) : 'Unknown age';
            const sexPart = state.patientSex || 'Unknown sex';
            const A = agePart + ', ' + sexPart + (state.allergyStatus ? ' | Allergies: ' + state.allergyStatus : '');

            const tParts = [];
            if (state.calloutTime) tParts.push('Callout ' + state.calloutTime);
            if (state.patientContactTime) tParts.push('Contact ' + state.patientContactTime);
            if (state.patientOnboardTime) tParts.push('On-board ' + state.patientOnboardTime);
            if (state.patientHandoverTime) tParts.push('Handover ' + state.patientHandoverTime);
            const T = tParts.length ? tParts.join(' · ') : 'Not recorded';

            const missionTag = state.missionType + (state.casevacCategory ? ' (' + state.casevacCategory + ')' : (state.sarNature ? ' (' + state.sarNature + ')' : ''));
            const locPart = state.calloutLocation ? ' @ ' + state.calloutLocation : '';
            const M = '[' + missionTag + locPart + '] ' + (state.chiefComplaint || 'No chief complaint entered') +
                      (state.caseSummary ? '\nSummary: ' + state.caseSummary : '');

            const iParts = [];
            if (state.injuryItems.length > 0) {
                state.injuryItems.forEach((it) => {
                    const desc = formatInjuryListWithSubtypes(it);
                    const ext = formatInjuryDetailsText(it);
                    iParts.push(it.part + ': ' + desc + (ext ? ' (' + ext + ')' : ''));
                });
            }
            if (state.assessmentItems.length > 0) {
                const lastA = state.assessmentItems[state.assessmentItems.length - 1];
                if (lastA.pupils) iParts.push('Pupils: ' + lastA.pupils);
                if ((lastA.painScore !== null && lastA.painScore !== undefined && lastA.painScore !== '') || formatLopqrstText(lastA.lopqrst)) {
                    const locTxt = formatPainLocationText(lastA.lopqrst);
                    const opqTxt = formatOpqrstOnlyText(lastA.lopqrst);
                    const sc = (lastA.painScore !== null && lastA.painScore !== undefined && lastA.painScore !== '') ? (lastA.painScore + '/10') : '';
                    const head = [locTxt, sc].filter(Boolean).join(' — ') || 'Assessed';
                    iParts.push('Pain: ' + head + (opqTxt ? ' [' + opqTxt + ']' : ''));
                }
                if (lastA.hstix) iParts.push('H\'stix: ' + lastA.hstix + ' mmol/L');
                if (lastA.temp) iParts.push('Temp: ' + lastA.temp + '°C (' + (lastA.tempRoute || 'Tympanic') + ')');
            }
            const I = iParts.length ? iParts.join('\n') : 'Nil specific injuries / assessment findings logged';

            let S = 'No vital signs logged';
            if (state.rowsData.length > 0) {
                const r = state.rowsData[state.rowsData.length - 1];
                const siStr = (r.sysNum !== null && r.sysNum > 0 && r.hrNum !== null) ? (' | SI ' + (r.hrNum / r.sysNum).toFixed(2)) : '';
                const perfStr = (Array.isArray(r.perfQual) && r.perfQual.length) ? (' | Perfusion: ' + r.perfQual.join(', ')) : '';
                S = '[' + r.time + '] AVPU ' + (r.avpu || '-') + ' | GCS ' + (r.gcsDisplay || '-') +
                    ' | Airway: ' + (r.airwayDisplay || '-') +
                    '\nBP ' + (r.bpDisplay || '-') + siStr + ' | HR ' + (r.hr || '-') +
                    ' | SpO2 ' + (r.spo2 || '-') + ' (' + (r.o2 || 'RA') + ') | RR ' + (r.rr || '-') +
                    (r.temp ? ' | Temp ' + r.temp + '°C' : '') + perfStr;
            }

            const tList = [];
            const rep = (window.ArrestMode && typeof window.ArrestMode.getReport === 'function') ? window.ArrestMode.getReport() : null;
            if (rep && rep.events && rep.events.length > 0) {
                const s = rep.summary;
                tList.push('BLS (' + (s.status || '').toUpperCase() + '): CPR ' + s.totalCprDuration +
                    ', Shocks: ' + s.totalShocks + ', Adrenaline: ' + (s.totalAdrenaline || 0) +
                    (s.roscTimes && s.roscTimes.length ? ', ROSC @ ' + s.roscTimes.join(', ') : ''));
            }
            if (state.traumaItems.length > 0) {
                tList.push('Trauma: ' + state.traumaItems.map((x) => x.equipment + ' (' + x.site + ' @ ' + x.time + ')').join(', '));
            }
            if (state.drugItems.length > 0) {
                tList.push('Meds: ' + state.drugItems.map((x) => x.name + ' ' + x.dose + ' ' + x.route + ' @ ' + x.time).join(', '));
            }
            if (state.handoverParty) {
                tList.push('Handover to: ' + formatHandoverPartyDisplay() + (state.patientHandoverTime ? ' @ ' + state.patientHandoverTime : ''));
            }
            const Tx = tList.length ? tList.join('\n') : 'Nil interventions logged';

            const rows = [
                ['A', 'Age & Sex', A],
                ['T', 'Time', T],
                ['M', 'Mechanism / Complaint', M],
                ['I', 'Injuries / Findings', I],
                ['S', 'Signs (Latest Vitals)', S],
                ['T', 'Treatments', Tx]
            ];
            const plain = 'GFS ATMIST HANDOVER\n' + rows.map((r) => r[0] + ' (' + r[1] + '): ' + r[2].replace(/\n/g, '; ')).join('\n');
            return { rows: rows, plain: plain };
        }

        function openAtmistModal() {
            const data = buildAtmistData();
            const grid = el('atmistGrid');
            const ta = el('atmistPlainText');
            if (grid) {
                grid.innerHTML = data.rows.map(([letter, title, val]) =>
                    '<div class="atmist-row">' +
                        '<div class="atmist-letter">' + letter + '</div>' +
                        '<div class="atmist-content"><strong>' + escapeHtml(title) + '</strong><span>' + escapeHtml(val) + '</span></div>' +
                    '</div>'
                ).join('');
            }
            if (ta) ta.value = data.plain;
            el('atmistModal').classList.remove('hidden');
        }

        function buildStructuredExportPayload() {
            syncMetadataInputsToState();
            const now = new Date();
            const arrestRep = (window.ArrestMode && typeof window.ArrestMode.getReport === 'function')
                ? window.ArrestMode.getReport()
                : null;
            const atmist = buildAtmistData();
            return {
                schema: 'gfs.clinical.record/v2',
                exportedAt: now.toISOString(),
                mission: {
                    type: state.missionType,
                    category: state.missionType === 'CASEVAC' ? state.casevacCategory : '',
                    sarNature: state.missionType === 'SAR' ? state.sarNature : '',
                    calloutTime: state.calloutTime,
                    calloutLocation: state.calloutLocation,
                    patientContactTime: state.patientContactTime,
                    patientOnboardTime: state.patientOnboardTime
                },
                patient: {
                    sex: state.patientSex,
                    ageYears: state.patientAge !== '' ? Number(state.patientAge) : null,
                    allergyStatus: state.allergyStatus,
                    chiefComplaint: state.chiefComplaint,
                    clinicalSummary: state.caseSummary
                },
                vitalsFlowsheet: state.rowsData,
                blsArrest: arrestRep && arrestRep.events && arrestRep.events.length > 0 ? {
                    summary: arrestRep.summary,
                    tracks: arrestRep.tracks,
                    events: arrestRep.events
                } : null,
                assessments: state.assessmentItems,
                trauma: {
                    injuries: state.injuryItems,
                    equipment: state.traumaItems
                },
                medications: state.drugItems,
                handover: {
                    time: state.patientHandoverTime,
                    party: state.handoverParty,
                    ambulanceNo: state.handoverAmbulanceNo ? ('A' + state.handoverAmbulanceNo) : '',
                    hospital: state.handoverHospital,
                    display: formatHandoverPartyDisplay()
                },
                atmistPlainText: atmist.plain,
                _rawState: state
            };
        }

        function openJsonExportModal() {
            const ta = el('jsonPayloadText');
            if (ta) {
                ta.value = JSON.stringify(buildStructuredExportPayload(), null, 2);
            }
            if (el('jsonExportModal')) el('jsonExportModal').classList.remove('hidden');
        }

        function utf8ToBase64Url(str) {
            const bytes = new TextEncoder().encode(str);
            let bin = '';
            for (let i = 0; i < bytes.length; i++) {
                bin += String.fromCharCode(bytes[i]);
            }
            return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        }

        function compactVitalsForQr(r) {
            if (!r) return null;
            const o = {};
            if (r.time && r.time !== '-') o.t = r.time;
            if (r.avpu && r.avpu !== '-') o.avpu = r.avpu;
            if (r.gcsDisplay && r.gcsDisplay !== '-') o.gcs = r.gcsDisplay;
            const air = r.airwayDisplay || (r.airwayPatent ? (r.airwayPatent === 'Yes' ? 'Patent' : (r.airwayAdjunct ? 'No (' + r.airwayAdjunct + ')' : 'No')) : '');
            if (air && air !== '-') o.air = air;
            if (r.bpDisplay && r.bpDisplay !== '-') o.bp = r.bpDisplay;
            if (r.hr && r.hr !== '-') o.hr = r.hr;
            if (r.spo2 && r.spo2 !== '-') o.spo2 = r.spo2;
            const o2 = r.o2Equip ? formatO2Combined(r.o2Equip, r.o2Flow) : (r.o2 || '');
            if (o2 && o2 !== 'RA' && o2 !== '-') o.o2 = o2;
            if (r.rr && r.rr !== '-') o.rr = r.rr;
            return o;
        }

        function formatAssessmentListForQr() {
            const out = [];
            state.assessmentItems.forEach((it) => {
                const parts = [];
                if (it.pupils) parts.push('Pupils ' + it.pupils);
                const lop = formatLopqrstText(it.lopqrst);
                if ((it.painScore !== null && it.painScore !== undefined && it.painScore !== '') || lop) {
                    const sc = (it.painScore !== null && it.painScore !== undefined && it.painScore !== '') ? (it.painScore + '/10') : '';
                    parts.push('Pain ' + [formatPainLocationText(it.lopqrst), sc, formatOpqrstOnlyText(it.lopqrst)].filter(Boolean).join(' '));
                }
                if (it.hstix) parts.push("H'stix " + it.hstix);
                if (it.temp) parts.push('Temp ' + it.temp + 'C' + (it.tempRoute ? ' ' + it.tempRoute : ''));
                if (parts.length) out.push((it.time ? it.time + ' ' : '') + parts.join('; '));
            });
            return out;
        }

        function buildCompactQrObject() {
            syncMetadataInputsToState();
            const now = new Date();
            const pad = (n) => (n < 10 ? '0' : '') + n;
            const dt = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
            const obj = { v: 1, dt: dt, mt: state.missionType };
            const cat = state.missionType === 'CASEVAC' ? state.casevacCategory : state.sarNature;
            if (cat) obj.cat = cat;
            if (state.calloutLocation) obj.loc = state.calloutLocation;
            if (state.calloutTime) obj.t0 = state.calloutTime;
            if (state.patientContactTime) obj.t1 = state.patientContactTime;
            if (state.patientOnboardTime) obj.t2 = state.patientOnboardTime;
            if (state.patientHandoverTime) obj.t3 = state.patientHandoverTime;
            if (state.patientSex) obj.sx = state.patientSex === 'Male' ? 'M' : (state.patientSex === 'Female' ? 'F' : state.patientSex);
            if (state.patientAge !== '') obj.ag = Number(state.patientAge);
            if (state.allergyStatus) obj.al = state.allergyStatus;
            if (state.chiefComplaint) obj.cc = state.chiefComplaint;
            if (state.caseSummary) obj.sm = state.caseSummary;
            if (state.rowsData.length > 0) {
                obj.vc = state.rowsData.length;
                obj.v1 = compactVitalsForQr(state.rowsData[0]);
                if (state.rowsData.length > 1) {
                    obj.vn = compactVitalsForQr(state.rowsData[state.rowsData.length - 1]);
                }
            }
            const asList = formatAssessmentListForQr();
            if (asList.length) obj.as = asList;
            if (state.injuryItems.length) {
                obj.in = state.injuryItems.map((it) => {
                    const desc = formatInjuryListWithSubtypes(it);
                    const ext = formatInjuryDetailsText(it);
                    return it.part + ': ' + desc + (ext ? ' (' + ext + ')' : '');
                });
            }
            if (state.traumaItems.length) {
                obj.tr = state.traumaItems.map((it) => (it.time ? it.time + ' ' : '') + it.equipment + (it.site && it.site !== 'N/A' ? ' @ ' + it.site : ''));
            }
            if (state.drugItems.length) {
                obj.dr = state.drugItems.map((it) => [it.time, it.name, it.dose !== '—' ? it.dose : '', it.route !== '—' ? it.route : ''].filter(Boolean).join(' '));
            }
            const ho = formatHandoverPartyDisplay();
            if (ho) obj.ho = ho;
            const arrestRep = (window.ArrestMode && typeof window.ArrestMode.getReport === 'function')
                ? window.ArrestMode.getReport()
                : null;
            if (arrestRep && Array.isArray(arrestRep.events) && arrestRep.events.length > 0 && arrestRep.summary) {
                const s = arrestRep.summary;
                const bls = {};
                if (s.cprStart) bls.cpr = s.cprStart;
                if (s.padsAttached) bls.pads = s.padsAttached;
                if (s.totalShocks) bls.sh = s.totalShocks;
                if (s.totalAdrenaline) bls.adr = s.totalAdrenaline;
                if (Array.isArray(s.roscTimes) && s.roscTimes.length) bls.rosc = s.roscTimes.join(',');
                if (s.totalCprDuration) bls.dur = s.totalCprDuration;
                obj.bls = bls;
            }
            return obj;
        }

        function encodeQrTransferPayload() {
            const obj = buildCompactQrObject();
            const encode = (o) => 'GFS1:' + utf8ToBase64Url(JSON.stringify(o));
            let code = encode(obj);
            let truncated = false;
            const MAX_QR_CHARS = 1800;

            const trimStr = (val, maxLen) => (typeof val === 'string' && val.length > maxLen) ? (val.slice(0, maxLen - 1) + '…') : val;
            if (code.length > MAX_QR_CHARS) {
                truncated = true;
                if (obj.sm) obj.sm = trimStr(obj.sm, 160);
                if (obj.cc) obj.cc = trimStr(obj.cc, 100);
                code = encode(obj);
            }
            if (code.length > MAX_QR_CHARS) {
                ['as', 'in', 'tr', 'dr'].forEach((k) => {
                    if (Array.isArray(obj[k]) && obj[k].length > 5) {
                        const extra = obj[k].length - 5;
                        obj[k] = obj[k].slice(0, 5).map((s) => trimStr(s, 72));
                        obj[k].push('+' + extra + ' more');
                    }
                });
                if (obj.sm) obj.sm = trimStr(obj.sm, 80);
                code = encode(obj);
            }
            if (code.length > MAX_QR_CHARS) {
                ['as', 'in', 'tr', 'dr'].forEach((k) => {
                    if (Array.isArray(obj[k]) && obj[k].length > 3) {
                        const extra = obj[k].length - 3;
                        obj[k] = obj[k].slice(0, 3).map((s) => trimStr(s, 48));
                        obj[k].push('+' + extra + ' more');
                    }
                });
                code = encode(obj);
            }

            const catLabel = obj.cat ? (' ' + obj.cat) : '';
            const demo = [obj.sx || '?', obj.ag !== undefined ? obj.ag : '?'].join('/');
            const summary = obj.mt + catLabel + (obj.loc ? ' · ' + obj.loc : '') + ' · ' + demo + ' · ' + code.length + ' chars';
            return { code, rawBytes: code.length, truncated, summary };
        }

        function openQrTransferModal() {
            if (typeof window.qrcode !== 'function') {
                showToast('QR library unavailable', true);
                return;
            }
            const res = encodeQrTransferPayload();
            lastQrPayload = res.code;

            const ecLevel = res.code.length <= 900 ? 'M' : 'L';
            const qr = window.qrcode(0, ecLevel);
            qr.addData(res.code);
            qr.make();

            const canvas = el('qrTransferCanvas');
            if (canvas) {
                const count = qr.getModuleCount();
                const margin = 4;
                const total = count + margin * 2;
                const cell = Math.max(2, Math.floor(320 / total));
                const px = total * cell;
                canvas.width = px;
                canvas.height = px;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, px, px);
                ctx.fillStyle = '#0f172a';
                for (let r = 0; r < count; r++) {
                    for (let c = 0; c < count; c++) {
                        if (qr.isDark(r, c)) {
                            ctx.fillRect((c + margin) * cell, (r + margin) * cell, cell, cell);
                        }
                    }
                }
            }

            if (el('qrSummaryMeta')) el('qrSummaryMeta').textContent = res.summary;
            if (el('qrTruncateNote')) el('qrTruncateNote').classList.toggle('hidden', !res.truncated);
            if (el('qrTransferModal')) el('qrTransferModal').classList.remove('hidden');
        }

        function downloadStructuredJson() {
            const payload = buildStructuredExportPayload();
            const jsonStr = JSON.stringify(payload, null, 2);
            const now = new Date();
            const pad = (n) => (n < 10 ? '0' : '') + n;
            const stamp = now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + '_' + pad(now.getHours()) + pad(now.getMinutes());
            const filename = 'GFS_Clinical_Record_' + state.missionType + '_' + stamp + '.json';
            const blob = new Blob([jsonStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            showToast('JSON exported: ' + filename);
        }

        function importStructuredJsonFile(file) {
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
                try {
                    const parsed = JSON.parse(String(reader.result || ''));
                    const src = (parsed && parsed._rawState && typeof parsed._rawState === 'object') ? parsed._rawState : parsed;
                    if (!src || typeof src !== 'object') throw new Error('Invalid JSON structure');
                    state = mergeStateWithDefaults(src);
                    applyStateToInputs();
                    flushReportRender();
                    flushSave(true);
                    if (el('jsonExportModal')) el('jsonExportModal').classList.add('hidden');
                    showToast('Clinical record imported from JSON');
                } catch (err) {
                    showToast('Invalid GFS clinical JSON file', true);
                }
            };
            reader.readAsText(file);
        }

        /* 11. EXPORT */
        function computeAdaptiveScale(element) {
            const w = Math.max(element.scrollWidth, 760);
            const h = Math.max(element.scrollHeight, 400);
            const maxPixels = 6000000;
            let scale = 1.5;
            if (w * h * scale * scale > maxPixels) {
                scale = Math.sqrt(maxPixels / (w * h));
            }
            return Math.max(1.0, Math.min(1.5, Number(scale.toFixed(2))));
        }

        function setExportCaptureMode(active) {
            document.documentElement.classList.toggle('is-capturing', active);
            document.querySelectorAll('.action-col').forEach((node) => {
                node.style.display = active ? 'none' : '';
            });
        }

        function revokeBlobUrls() {
            if (lastPngBlobUrl) {
                URL.revokeObjectURL(lastPngBlobUrl);
                lastPngBlobUrl = null;
            }
            if (lastPdfBlobUrl) {
                URL.revokeObjectURL(lastPdfBlobUrl);
                lastPdfBlobUrl = null;
            }
            lastPngBlob = null;
            lastPdfBlob = null;
            lastCapturedHtml = '';
            lastCapturedCanvas = null;
        }

        async function captureCleanReportCanvas() {
            flushReportRender();
            const src = el('captureArea');
            const htmlKey = src.innerHTML;
            if (lastCapturedCanvas && lastCapturedHtml === htmlKey) {
                return lastCapturedCanvas;
            }

            const stage = document.createElement('div');
            stage.id = 'gfsCaptureStage';
            stage.style.cssText = 'position:fixed;left:-10000px;top:0;width:820px;background:#ffffff;padding:0;margin:0;z-index:-1;pointer-events:none;overflow:visible;';
            const clone = src.cloneNode(true);
            clone.removeAttribute('id');
            clone.style.cssText = 'width:820px !important;min-width:820px !important;max-width:820px !important;padding:22px 24px !important;margin:0 !important;background:#ffffff !important;color:#0f172a !important;box-sizing:border-box !important;';
            clone.querySelectorAll('.action-col').forEach((node) => { node.remove(); });
            stage.appendChild(clone);
            document.body.appendChild(stage);

            const skipIds = new Set([
                'appRoot', 'pickerSheet', 'toastBanner', 'atmistModal',
                'jsonExportModal', 'pngPreviewModal', 'pdfPreviewModal', 'clearModal'
            ]);

            try {
                await new Promise((resolve) => requestAnimationFrame(resolve));
                const scale = computeAdaptiveScale(clone);
                const canvas = await window.html2canvas(clone, {
                    scale: scale,
                    backgroundColor: '#ffffff',
                    width: 820,
                    height: clone.scrollHeight,
                    windowWidth: 820,
                    windowHeight: clone.scrollHeight,
                    scrollX: 0,
                    scrollY: 0,
                    x: 0,
                    y: 0,
                    useCORS: true,
                    logging: false,
                    ignoreElements: (node) => Boolean(node && node.id && skipIds.has(node.id))
                });
                lastCapturedHtml = htmlKey;
                lastCapturedCanvas = canvas;
                return canvas;
            } finally {
                stage.remove();
            }
        }

        async function shareOrDownloadBlob(blob, blobUrl, filename, mimeType) {
            if (blob && navigator.share && typeof File === 'function') {
                try {
                    const file = new File([blob], filename, { type: mimeType });
                    if (!navigator.canShare || navigator.canShare({ files: [file] })) {
                        await navigator.share({
                            files: [file],
                            title: 'GFS Clinical Record'
                        });
                        return;
                    }
                } catch (err) {
                    if (err && err.name === 'AbortError') return;
                }
            }
            if (blobUrl) {
                const a = document.createElement('a');
                a.href = blobUrl;
                a.download = filename;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                showToast('Downloaded ' + filename);
            }
        }

        async function exportImagePNG() {
            const btn = el('btnPng');
            const origHtml = btn.innerHTML;
            btn.innerHTML = '<span>⏳ Rendering...</span>';
            try {
                await ensureExportLibs();
                const canvas = await captureCleanReportCanvas();
                if (!canvas || canvas.width === 0 || canvas.height === 0) {
                    throw new Error('Empty canvas');
                }
                const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
                if (!blob) throw new Error('PNG blob failed');

                if (lastPngBlobUrl) URL.revokeObjectURL(lastPngBlobUrl);
                lastPngBlob = blob;
                lastPngBlobUrl = URL.createObjectURL(blob);
                const filename = 'GFS_Clinical_Record_' + state.missionType + '.png';

                if (el('pngDirectLink')) el('pngDirectLink').href = lastPngBlobUrl;
                if (el('pngFallbackBox')) el('pngFallbackBox').classList.remove('hidden');

                const previewImg = el('pngPreviewImg');
                const dlBtn = el('pngModalDownloadBtn');
                if (previewImg) previewImg.src = lastPngBlobUrl;
                if (dlBtn) {
                    dlBtn.href = lastPngBlobUrl;
                    dlBtn.setAttribute('download', filename);
                }
                if (el('pngPreviewModal')) el('pngPreviewModal').classList.remove('hidden');
                showToast('PNG ready — long-press or tap Share / Save');
            } catch (err) {
                showToast('Unable to generate PNG — try PDF', true);
            } finally {
                btn.innerHTML = origHtml;
            }
        }

        async function exportReportPDF() {
            const btn = el('btnPdf');
            const origHtml = btn.innerHTML;
            btn.innerHTML = '<span>⏳ Generating...</span>';

            try {
                await ensureExportLibs();
                const canvas = await captureCleanReportCanvas();
                if (!canvas || canvas.width === 0 || canvas.height === 0) {
                    throw new Error('Empty canvas');
                }

                const jsPDF = window.jspdf.jsPDF;
                const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

                const pageW = pdf.internal.pageSize.getWidth();
                const pageH = pdf.internal.pageSize.getHeight();
                const margin = 10;
                const maxW = pageW - margin * 2;
                const maxH = pageH - margin * 2;

                const totalRenderH = (canvas.height * maxW) / canvas.width;

                if (totalRenderH <= maxH) {
                    const imgData = canvas.toDataURL('image/jpeg', 0.9);
                    pdf.addImage(imgData, 'JPEG', margin, margin, maxW, totalRenderH);
                } else {
                    const pxPerMm = canvas.width / maxW;
                    const slicePxH = Math.floor(maxH * pxPerMm);
                    let yOffsetPx = 0;
                    let pageIdx = 0;
                    while (yOffsetPx < canvas.height) {
                        const thisH = Math.min(slicePxH, canvas.height - yOffsetPx);
                        const pageCanvas = document.createElement('canvas');
                        pageCanvas.width = canvas.width;
                        pageCanvas.height = thisH;
                        const ctx = pageCanvas.getContext('2d');
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
                        ctx.drawImage(canvas, 0, yOffsetPx, canvas.width, thisH, 0, 0, canvas.width, thisH);
                        const sliceData = pageCanvas.toDataURL('image/jpeg', 0.9);
                        const sliceMmH = thisH / pxPerMm;
                        if (pageIdx > 0) pdf.addPage();
                        pdf.addImage(sliceData, 'JPEG', margin, margin, maxW, sliceMmH);
                        yOffsetPx += thisH;
                        pageIdx++;
                    }
                }

                const pdfBlob = pdf.output('blob');
                if (lastPdfBlobUrl) URL.revokeObjectURL(lastPdfBlobUrl);
                lastPdfBlob = pdfBlob;
                lastPdfBlobUrl = URL.createObjectURL(pdfBlob);

                if (el('pdfDirectLink')) el('pdfDirectLink').href = lastPdfBlobUrl;
                if (el('pdfFallbackBox')) el('pdfFallbackBox').classList.remove('hidden');

                const thumb = el('pdfPreviewThumb');
                const openBtn = el('pdfModalOpenBtn');
                if (thumb) thumb.src = canvas.toDataURL('image/jpeg', 0.85);
                if (openBtn) openBtn.href = lastPdfBlobUrl;

                if (el('pdfPreviewModal')) el('pdfPreviewModal').classList.remove('hidden');
                showToast('PDF ready — tap Share / Print PDF');
            } catch (err) {
                showToast('Triggered native browser PDF print');
                setTimeout(() => window.print(), 250);
            } finally {
                btn.innerHTML = origHtml;
            }
        }

        /* 12. CLEAR ALL */
        function executeClearAll() {
            clearTimeout(saveDebounceTimer);
            clearTimeout(reportDebounceTimer);
            if (reportRafId) {
                cancelAnimationFrame(reportRafId);
                reportRafId = null;
            }
            reportDirty = false;

            try {
                syncMetadataInputsToState();
                safeStorage.setItem(UNDO_KEY, JSON.stringify(state));
            } catch (e) {}

            state = createDefaultPersistedState();
            safeStorage.removeItem(STORAGE_KEY);
            try { window.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
            try { window.localStorage.removeItem('gfs_arrest_mode_v1'); } catch (e) {}
            try { window.localStorage.removeItem('arrestMode.v1'); } catch (e) {}
            revokeBlobUrls();

            try { if (pickerState) closePicker(); } catch (e) {}
            ui.gcsOpen = false;
            ui.moiQuickOpen = false;
            ui.selectedMoiCat = '';
            ui.sampleOpen = false;
            ui.sample = { P: [] };
            ui.lopqrstOpen = false;
            ui.activeAssessTab = '';

            // Explicitly wipe all input values & defaultValues across the entire app
            const allInputIds = [
                'calloutTime', 'calloutLocation', 'patientContactTime', 'patientOnboardTime',
                'patientHandoverTime', 'ambulanceNumberInput', 'patientAge', 'allergyStatus',
                'chiefComplaint', 'caseSummary',
                'vitalTime', 'sys', 'dia', 'hr', 'spo2', 'rr', 'gcsCustomInput',
                'hstixInput', 'hstixTimeInput', 'temp', 'tempTimeInput',
                'lopqrstFreeL', 'lopqrstFreeO', 'lopqrstFreeP', 'lopqrstFreeQ', 'lopqrstFreeR', 'lopqrstFreeS', 'lopqrstFreeT',
                'injurySizeInput', 'injuryBurnDepthInput', 'injuryImpaledInput', 'injuryNoteInput',
                'equipTimeInput', 'drugNameInput', 'drugDoseInput', 'drugRouteInput', 'drugTimeInput'
            ];
            allInputIds.forEach((id) => {
                const node = el(id);
                if (node) {
                    node.value = '';
                    node.defaultValue = '';
                }
            });

            if (el('tempRoute')) el('tempRoute').value = 'Tympanic';
            if (el('o2Equip')) {
                el('o2Equip').value = 'Room Air (RA)';
                syncO2FlowDropdown('Room Air (RA)', '');
            }

            try { updateSampleChipsUI(); } catch (e) {}
            try { updateLopqrstUI(); } catch (e) {}
            try { resetVitalsForm(); } catch (e) {}
            try {
                if (window.ArrestMode && typeof window.ArrestMode.reset === 'function') {
                    window.ArrestMode.reset(true);
                }
            } catch (e) {}
            try { resetAssessmentForm(); } catch (e) {}
            try { resetInjuryForm(); } catch (e) {}
            try { resetEquipForm(); } catch (e) {}
            try { resetDrugForm(); } catch (e) {}

            if (el('pngFallbackBox')) el('pngFallbackBox').classList.add('hidden');
            if (el('pdfFallbackBox')) el('pdfFallbackBox').classList.add('hidden');
            if (el('clearModal')) el('clearModal').classList.add('hidden');
            if (el('atmistModal')) el('atmistModal').classList.add('hidden');
            if (el('autoSaveText')) el('autoSaveText').innerText = 'Auto-saved';

            setActivePartTab('part1', false);
            syncDrawersUI();
            applyStateToInputs();
            updateInjuryMappingUI();
            updateTraumaEquipUI();
            flushReportRender();
            showUndoBanner();
            showToast('All records cleared');
        }

        /* 13. EVENT DELEGATION */
        function handleDelegatedClick(e) {
            function applyBodyZoneSelection(mode, zoneName) {
                if (mode === 'injury') {
                    if (ui.selectedInjuryZone === zoneName) {
                        ui.selectedInjuryZone = '';
                        ui.selectedDcaps = [];
                    } else {
                        ui.selectedInjuryZone = zoneName;
                    }
                    updateInjuryMappingUI();
                } else if (mode === 'equip') {
                    ui.selectedEquipZone = (ui.selectedEquipZone === zoneName) ? '' : zoneName;
                    updateTraumaEquipUI();
                } else if (mode === 'pain') {
                    const pIdx = ui.lopqrst.L.indexOf(zoneName);
                    if (pIdx >= 0) ui.lopqrst.L.splice(pIdx, 1);
                    else ui.lopqrst.L.push(zoneName);
                    renderPainBodyStage();
                }
            }

            const zoneEl = e.target.closest('[data-zone]');
            if (zoneEl) {
                const zoneName = zoneEl.getAttribute('data-zone');
                const stage = zoneEl.closest('[data-body-mode]');
                if (!stage) return;
                applyBodyZoneSelection(stage.getAttribute('data-body-mode'), zoneName);
                return;
            }

            const btn = e.target.closest('[data-action]');
            if (!btn) return;
            const action = btn.getAttribute('data-action');
            const val = btn.getAttribute('data-val');
            const idx = btn.hasAttribute('data-idx') ? Number(btn.getAttribute('data-idx')) : -1;

            switch (action) {
                case 'toggle-theme': {
                    const next = document.documentElement.classList.contains('day-mode') ? 'night' : 'day';
                    try { localStorage.setItem(THEME_KEY, next); } catch (err) {}
                    applyThemeMode(next);
                    showToast(next === 'night' ? '🌙 Night Mode' : '☀️ Day Mode');
                    break;
                }
                case 'copy-last-vitals':
                    copyLastVitalsToForm();
                    break;
                case 'toggle-portrait-preview':
                    setPortraitPreviewMode(!document.body.classList.contains('portrait-preview-open'));
                    break;
                case 'set-part-tab':
                    setPortraitPreviewMode(false);
                    setActivePartTab(val, true);
                    break;
                case 'jump-vitals-tab':
                    e.preventDefault();
                    setPortraitPreviewMode(false);
                    setActivePartTab('part3', true);
                    break;
                case 'undo-restore':
                    restoreUndoBackup();
                    break;
                case 'undo-dismiss':
                    dismissUndoBanner();
                    break;
                case 'set-mission':
                    if (state.missionType !== val) {
                        state.missionType = val;
                        if (val === 'SAR') {
                            state.isOtherLocation = false;
                            el('calloutLocation').value = '';
                        }
                        dismissUndoBanner();
                        updateMissionUI();
                        updateLocationPresetUI();
                        flushReportRender();
                        flushSave(true);
                    }
                    break;
                case 'set-category':
                    state.casevacCategory = (state.casevacCategory === val) ? '' : val;
                    dismissUndoBanner();
                    updateCategoryUI();
                    flushReportRender();
                    flushSave(true);
                    break;
                case 'set-sar-nature':
                    state.sarNature = (state.sarNature === val) ? '' : val;
                    dismissUndoBanner();
                    updateSarNatureUI();
                    flushReportRender();
                    flushSave(true);
                    break;
                case 'toggle-bls':
                    state.blsOpen = !state.blsOpen;
                    dismissUndoBanner();
                    updateBlsPanelUI();
                    flushReportRender();
                    flushSave(true);
                    break;
                                case 'set-location':
                    state.isOtherLocation = false;
                    el('calloutLocation').value = val;
                    el('calloutLocationWrapper').classList.add('hidden');
                    dismissUndoBanner();
                    updateLocationPresetUI();
                    flushReportRender();
                    flushSave(true);
                    break;
                case 'select-others-location':
                    state.isOtherLocation = true;
                    el('calloutLocationWrapper').classList.remove('hidden');
                    if (CASEVAC_PRESETS.includes(el('calloutLocation').value.trim())) {
                        el('calloutLocation').value = '';
                    }
                    el('calloutLocation').focus();
                    dismissUndoBanner();
                    updateLocationPresetUI();
                    flushReportRender();
                    flushSave(true);
                    break;
                case 'stamp-time': {
                    const target = el(val);
                    if (!target) break;
                    target.value = nowHHMM();
                    if (target.getAttribute('data-time-field') === 'meta') {
                        dismissUndoBanner();
                        flushReportRender();
                        flushSave(true);
                    }
                    break;
                }
                case 'set-sex':
                    state.patientSex = (state.patientSex === val) ? '' : val;
                    dismissUndoBanner();
                    updateSexUI();
                    flushReportRender();
                    flushSave(true);
                    break;
                case 'set-handover-party':
                    state.handoverParty = (state.handoverParty === val) ? '' : val;
                    dismissUndoBanner();
                    updateHandoverPartyUI();
                    flushReportRender();
                    flushSave(true);
                    break;
                case 'done-ambulance-no': {
                    const ambInp = el('ambulanceNumberInput');
                    if (ambInp) ambInp.blur();
                    syncMetadataInputsToState();
                    flushReportRender();
                    flushSave(true);
                    showToast(state.handoverAmbulanceNo ? ('Ambulance A' + state.handoverAmbulanceNo + ' saved') : 'Ambulance saved');
                    break;
                }
                case 'close-png-modal':
                    if (el('pngPreviewModal')) el('pngPreviewModal').classList.add('hidden');
                    break;
                case 'png-backdrop':
                    if (e.target === btn && el('pngPreviewModal')) el('pngPreviewModal').classList.add('hidden');
                    break;
                case 'share-png':
                    shareOrDownloadBlob(lastPngBlob, lastPngBlobUrl, 'GFS_Clinical_Record_' + state.missionType + '.png', 'image/png');
                    break;
                case 'close-pdf-modal':
                    if (el('pdfPreviewModal')) el('pdfPreviewModal').classList.add('hidden');
                    break;
                case 'pdf-backdrop':
                    if (e.target === btn && el('pdfPreviewModal')) el('pdfPreviewModal').classList.add('hidden');
                    break;
                case 'share-pdf':
                    shareOrDownloadBlob(lastPdfBlob, lastPdfBlobUrl, 'GFS_Clinical_Record_' + state.missionType + '.pdf', 'application/pdf');
                    break;
                case 'open-qr-modal':
                    openQrTransferModal();
                    break;
                case 'close-qr-modal':
                    if (el('qrTransferModal')) el('qrTransferModal').classList.add('hidden');
                    break;
                case 'qr-backdrop':
                    if (e.target === btn && el('qrTransferModal')) el('qrTransferModal').classList.add('hidden');
                    break;
                case 'copy-qr-payload':
                    if (!lastQrPayload) lastQrPayload = encodeQrTransferPayload().code;
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(lastQrPayload).then(
                            () => showToast('Transfer QR code text copied'),
                            () => showToast('Unable to copy QR text', true)
                        );
                    } else {
                        showToast('Clipboard unavailable', true);
                    }
                    break;
                case 'set-ae-hospital':
                    state.handoverHospital = (state.handoverHospital === val) ? '' : val;
                    dismissUndoBanner();
                    updateHandoverPartyUI();
                    flushReportRender();
                    flushSave(true);
                    break;
                case 'set-allergy-preset':
                    el('allergyStatus').value = (el('allergyStatus').value.trim() === val) ? '' : val;
                    dismissUndoBanner();
                    updateAllergyPresetUI();
                    flushReportRender();
                    flushSave(true);
                    break;
                case 'set-avpu':
                    ui.selectedAvpu = (ui.selectedAvpu === val) ? '' : val;
                    updateAvpuUI();
                    updateAirwayUI();
                    break;
                case 'set-airway':
                    ui.airwayPatent = (ui.airwayPatent === val) ? '' : val;
                    if (ui.airwayPatent !== 'No') {
                        ui.airwayAdjunct = '';
                        ui.airwayAdjunctSize = '';
                    }
                    updateAirwayUI();
                    break;
                case 'set-airway-adjunct':
                    ui.airwayAdjunct = (ui.airwayAdjunct === val) ? '' : val;
                    if (ui.airwayAdjunct !== 'I-Gel') ui.airwayAdjunctSize = '';
                    updateAirwayUI();
                    break;
                case 'set-igel-size':
                    ui.airwayAdjunctSize = (ui.airwayAdjunctSize === val) ? '' : val;
                    updateAirwayUI();
                    break;
                case 'toggle-drawer':
                    if (val === 'gcs') {
                        ui.gcsOpen = !ui.gcsOpen;
                        if (ui.gcsOpen) {
                            ui.gcsPickedInSession = { E: false, V: false, M: false };
                        }
                    }
                    syncDrawersUI();
                    break;
                case 'gcs-preset-15':
                    ui.gcsEye = 4;
                    ui.gcsVerbal = 5;
                    ui.gcsMotor = 6;
                    ui.gcsPickedInSession = { E: true, V: true, M: true };
                    el('gcsCustomInput').value = '';
                    updateGcsUI();
                    ui.gcsOpen = false;
            ui.selectedMoiCat = '';
            ui.sampleOpen = false;
            ui.sample = { P: [] };
            ui.lopqrstOpen = false;
            updateSampleChipsUI();
            updateLopqrstUI();
                    syncDrawersUI();
                    break;
                case 'set-gcs': {
                    const part = btn.getAttribute('data-part');
                    const score = Number(val);
                    if (part === 'E') {
                        ui.gcsEye = (ui.gcsEye === score) ? null : score;
                        ui.gcsPickedInSession.E = ui.gcsEye !== null;
                    } else if (part === 'V') {
                        ui.gcsVerbal = (ui.gcsVerbal === score) ? null : score;
                        ui.gcsPickedInSession.V = ui.gcsVerbal !== null;
                    } else if (part === 'M') {
                        ui.gcsMotor = (ui.gcsMotor === score) ? null : score;
                        ui.gcsPickedInSession.M = ui.gcsMotor !== null;
                    }
                    updateGcsUI();
                    if (ui.gcsEye !== null && ui.gcsVerbal !== null && ui.gcsMotor !== null &&
                        ui.gcsPickedInSession.E && ui.gcsPickedInSession.V && ui.gcsPickedInSession.M) {
                        ui.gcsOpen = false;
            ui.selectedMoiCat = '';
            ui.sampleOpen = false;
            ui.sample = { P: [] };
            ui.lopqrstOpen = false;
            updateSampleChipsUI();
            updateLopqrstUI();
                        syncDrawersUI();
                    }
                    break;
                }
                case 'clear-gcs':
                    ui.gcsEye = null;
                    ui.gcsVerbal = null;
                    ui.gcsMotor = null;
                    ui.gcsPickedInSession = { E: false, V: false, M: false };
                    el('gcsCustomInput').value = '';
                    updateGcsUI();
                    showToast('GCS cleared');
                    break;
                case 'pupil-preset': {
                    const presets = {
                        pearl: [3, '+', 3, '+'],
                        pinpoint: [2, '-', 2, '-'],
                        'uni-l': [6, '-', 3, '+'],
                        'uni-r': [3, '+', 6, '-'],
                        bilateral: [6, '-', 6, '-']
                    };
                    const p = presets[val];
                    if (p) {
                        ui.pupilLSize = p[0]; ui.pupilLReact = p[1];
                        ui.pupilRSize = p[2]; ui.pupilRReact = p[3];
                        document.querySelectorAll('#pupilQuickPresets .preset-btn').forEach((b) => {
                            b.classList.toggle('selected', b === btn);
                        });
                        updatePupilsUI();
                    }
                    break;
                }
                case 'set-pupil-size': {
                    const eye = btn.getAttribute('data-eye');
                    const sz = Number(val);
                    if (eye === 'L') ui.pupilLSize = (ui.pupilLSize === sz) ? null : sz;
                    else ui.pupilRSize = (ui.pupilRSize === sz) ? null : sz;
                    document.querySelectorAll('#pupilQuickPresets .preset-btn').forEach((b) => b.classList.remove('selected'));
                    updatePupilsUI();
                    break;
                }
                case 'set-pupil-react': {
                    const eye = btn.getAttribute('data-eye');
                    if (eye === 'L') ui.pupilLReact = (ui.pupilLReact === val) ? '' : val;
                    else ui.pupilRReact = (ui.pupilRReact === val) ? '' : val;
                    document.querySelectorAll('#pupilQuickPresets .preset-btn').forEach((b) => b.classList.remove('selected'));
                    updatePupilsUI();
                    break;
                }
                case 'clear-pupils':
                    ui.pupilLSize = null; ui.pupilLReact = '';
                    ui.pupilRSize = null; ui.pupilRReact = '';
                    document.querySelectorAll('#pupilQuickPresets .preset-btn').forEach((b) => b.classList.remove('selected'));
                    updatePupilsUI();
                    showToast('Pupil reaction cleared');
                    break;

                /* ---- Wheel / quality picker ---- */
                case 'quick-pulse-qual': {
                    if (ui.pulseQual.includes(val)) {
                        ui.pulseQual = ui.pulseQual.filter((x) => x !== val);
                    } else {
                        ui.pulseQual = [val];
                    }
                    updateQualityButtons();
                    break;
                }
                case 'quick-perf-qual': {
                    if (ui.perfusionQual.includes(val)) {
                        ui.perfusionQual = ui.perfusionQual.filter((x) => x !== val);
                    } else {
                        ui.perfusionQual = [val];
                    }
                    updateQualityButtons();
                    break;
                }
                case 'quick-breath-qual': {
                    if (ui.breathQual.includes(val)) {
                        ui.breathQual = ui.breathQual.filter((x) => x !== val);
                    } else {
                        ui.breathQual = [val];
                    }
                    updateQualityButtons();
                    break;
                }
                case 'select-equip-injured-site':
                    ui.selectedEquipZone = (ui.selectedEquipZone === val) ? '' : val;
                    updateTraumaEquipUI();
                    break;
                case 'open-wheel':
                    openWheel(val);
                    break;
                case 'open-quality':
                    openQualitySheet(val);
                    break;
                case 'open-hstix-wheel':
                    openHstixWheel();
                    break;
                case 'open-time-wheel':
                    openTimeWheel(val);
                    break;
                case 'wheel-tap': {
                    const vp = btn.closest('.wheel-viewport');
                    if (vp) {
                        vp.scrollTop = idx * WHEEL_ITEM_H;
                        refreshWheelActive(vp);
                        if (pickerState && pickerState.mode === 'wheel') {
                            const colId = vp.getAttribute('data-col');
                            if (colId) pickerState.touchedCols.add(colId);
                            scheduleWheelAutoCommit();
                        }
                    }
                    break;
                }
                case 'toggle-quality':
                    toggleQuality(btn.getAttribute('data-q'), val);
                    renderQualitySheet();
                    updateQualityButtons();
                    break;
                case 'quality-preset': {
                    const qKey = btn.getAttribute('data-q');
                    const p = QUALITY_CONFIG[qKey].presets[Number(val)];
                    if (p) {
                        ui[QUALITY_CONFIG[qKey].stateKey] = p.vals.slice();
                        renderQualitySheet();
                        updateQualityButtons();
                    }
                    break;
                }
                case 'picker-done':
                    commitPicker();
                    break;
                case 'picker-clear':
                    clearPicker();
                    break;
                case 'picker-backdrop':
                    if (e.target === btn) closePicker();
                    break;

                case 'submit-vitals':
                    submitVitalsRow();
                    break;
                case 'cancel-vitals-edit':
                    resetVitalsForm();
                    renderVitalsTable();
                    showToast('Edit cancelled');
                    break;
                case 'edit-vitals':
                    startEditVitalsRow(idx);
                    break;
                case 'del-vitals':
                    if (idx >= 0 && idx < state.rowsData.length) {
                        if (ui.editingVitalsIdx !== null) resetVitalsForm();
                        state.rowsData.splice(idx, 1);
                        flushReportRender();
                        flushSave(true);
                        showToast('Vitals entry deleted');
                    }
                    break;
                case 'toggle-intervention':
                    if (val === 'assessment') state.assessmentPanelOpen = !state.assessmentPanelOpen;
                    else if (val === 'trauma') state.traumaPanelOpen = !state.traumaPanelOpen;
                    else if (val === 'medical') state.medicalPanelOpen = !state.medicalPanelOpen;
                    dismissUndoBanner();
                    updateInterventionPanelsUI();
                    flushReportRender();
                    flushSave(true);
                    break;
                case 'set-pain-score': {
                    const n = Number(val);
                    ui.selectedPainScore = (ui.selectedPainScore === n) ? null : n;
                    updatePainScoreUI();
                    break;
                }
                case 'select-assess-tab':
                    ui.activeAssessTab = (ui.activeAssessTab === val) ? '' : val;
                    updateAssessTabUI();
                    break;
                case 'clear-pain':
                    ui.selectedPainScore = null;
                    ui.lopqrst = { L: [], O: [], P: [], Q: [], R: [], S: [], T: [] };
                    ['L', 'O', 'P', 'Q', 'R', 'S', 'T'].forEach((k) => {
                        if (el('lopqrstFree' + k)) el('lopqrstFree' + k).value = '';
                    });
                    updatePainScoreUI();
                    updateLopqrstUI();
                    break;
                case 'toggle-lopqrst':
                    ui.lopqrstOpen = !ui.lopqrstOpen;
                    updateLopqrstUI();
                    break;
                case 'toggle-lopqrst-chip': {
                    const part = btn.getAttribute('data-part');
                    if (!ui.lopqrst[part]) break;
                    const idxP = ui.lopqrst[part].indexOf(val);
                    if (idxP >= 0) ui.lopqrst[part].splice(idxP, 1);
                    else ui.lopqrst[part].push(val);
                    updateLopqrstUI();
                    break;
                }
                case 'add-assessment': {
                    const pupilStr = formatPupilSummary();
                    const hstixRaw = el('hstixInput').value.trim();
                    const tempRaw = el('temp') ? el('temp').value.trim() : '';
                    const tempRouteVal = el('tempRoute') ? el('tempRoute').value : 'Tympanic';
                    const tRaw = (ui.activeAssessTab === 'temp' && el('tempTimeInput') && el('tempTimeInput').value.trim())
                        ? el('tempTimeInput').value.trim()
                        : el('hstixTimeInput').value.trim();
                    const combinedLop = getLopqrstCombinedObject();
                    const hasPain = ui.selectedPainScore !== null || Boolean(formatLopqrstText(combinedLop));
                    if (!pupilStr && !hstixRaw && !hasPain && !tempRaw) {
                        showToast('Please record Pupil, Pain, H\'stix, or Temp first.', true);
                        break;
                    }
                    if (hstixRaw !== '' && isNaN(Number(hstixRaw))) {
                        showToast('Invalid H\'stix numeric value.', true);
                        break;
                    }
                    let tStr = nowHHMM();
                    if (tRaw !== '') {
                        const fmt = formatFourDigitTime(tRaw);
                        if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(fmt)) {
                            showToast('Invalid time format.', true);
                            break;
                        }
                        tStr = fmt;
                    }
                    const entry = {
                        time: tStr,
                        pupils: pupilStr,
                        painScore: ui.selectedPainScore !== null ? ui.selectedPainScore : null,
                        lopqrst: combinedLop,
                        lopqrstFree: {
                            L: el('lopqrstFreeL') ? el('lopqrstFreeL').value.trim() : '',
                            O: el('lopqrstFreeO') ? el('lopqrstFreeO').value.trim() : '',
                            P: el('lopqrstFreeP') ? el('lopqrstFreeP').value.trim() : '',
                            Q: el('lopqrstFreeQ') ? el('lopqrstFreeQ').value.trim() : '',
                            R: el('lopqrstFreeR') ? el('lopqrstFreeR').value.trim() : '',
                            S: el('lopqrstFreeS') ? el('lopqrstFreeS').value.trim() : '',
                            T: el('lopqrstFreeT') ? el('lopqrstFreeT').value.trim() : ''
                        },
                        hstix: hstixRaw !== '' ? Number(hstixRaw).toFixed(1) : '',
                        temp: tempRaw !== '' && !isNaN(Number(tempRaw)) ? Number(tempRaw).toFixed(1) : '',
                        tempRoute: tempRaw !== '' ? tempRouteVal : '',
                        pupilLSize: ui.pupilLSize,
                        pupilLReact: ui.pupilLReact,
                        pupilRSize: ui.pupilRSize,
                        pupilRReact: ui.pupilRReact
                    };
                    const wasEdit = ui.editingAssessmentIdx;
                    if (wasEdit !== null && wasEdit >= 0 && wasEdit < state.assessmentItems.length) {
                        state.assessmentItems[wasEdit] = entry;
                    } else {
                        state.assessmentItems.push(entry);
                    }
                    dismissUndoBanner();
                    resetAssessmentForm();
                    renderAssessmentMiniList();
                    flushReportRender();
                    flushSave(true);
                    showToast(wasEdit !== null ? 'Assessment updated' : 'Patient assessment logged at ' + tStr);
                    break;
                }
                case 'edit-assessment': {
                    if (idx < 0 || idx >= state.assessmentItems.length) break;
                    const item = state.assessmentItems[idx];
                    ui.editingAssessmentIdx = idx;
                    state.assessmentPanelOpen = true;
                    updateInterventionPanelsUI();
                    ui.pupilLSize = item.pupilLSize !== undefined ? item.pupilLSize : null;
                    ui.pupilLReact = item.pupilLReact || '';
                    ui.pupilRSize = item.pupilRSize !== undefined ? item.pupilRSize : null;
                    ui.pupilRReact = item.pupilRReact || '';
                    if (ui.pupilLSize === null && !ui.pupilLReact && item.pupils) {
                        const m = item.pupils.match(/L\s*(\d+)mm\s*\(([^)]+)\)\s*\/\s*R\s*(\d+)mm\s*\(([^)]+)\)/);
                        if (m) {
                            ui.pupilLSize = Number(m[1]); ui.pupilLReact = m[2];
                            ui.pupilRSize = Number(m[3]); ui.pupilRReact = m[4];
                        }
                    }
                    ui.selectedPainScore = (item.painScore !== null && item.painScore !== undefined && item.painScore !== '') ? Number(item.painScore) : null;
                    const srcL = item.lopqrst || {};
                    const srcFree = item.lopqrstFree || {};
                    ui.lopqrst = {
                        L: Array.isArray(srcL.L) ? srcL.L.slice() : [],
                        O: Array.isArray(srcL.O) ? srcL.O.slice() : [],
                        P: Array.isArray(srcL.P) ? srcL.P.slice() : [],
                        Q: Array.isArray(srcL.Q) ? srcL.Q.slice() : [],
                        R: Array.isArray(srcL.R) ? srcL.R.slice() : [],
                        S: Array.isArray(srcL.S) ? srcL.S.slice() : [],
                        T: Array.isArray(srcL.T) ? srcL.T.slice() : []
                    };
                    ['L', 'O', 'P', 'Q', 'R', 'S', 'T'].forEach((k) => {
                        if (el('lopqrstFree' + k)) el('lopqrstFree' + k).value = srcFree[k] || '';
                    });
                    if (formatOpqrstOnlyText(ui.lopqrst)) ui.lopqrstOpen = true;
                    updateLopqrstUI();
                    document.querySelectorAll('#pupilQuickPresets .preset-btn').forEach((b) => b.classList.remove('selected'));
                    updatePupilsUI();
                    updatePainScoreUI();
                    el('hstixInput').value = item.hstix || '';
                    updateHstixStatusUI();
                    el('hstixTimeInput').value = item.time || '';
                    if (el('temp')) el('temp').value = item.temp || '';
                    if (el('tempRoute')) el('tempRoute').value = item.tempRoute || 'Tympanic';
                    if (el('tempTimeInput')) el('tempTimeInput').value = item.time || '';
                    updateTempAssessStatusUI();
                    el('btnAddAssessment').innerHTML = '<span>💾 Update Assessment Record</span>';
                    el('btnCancelAssessmentEdit').classList.remove('hidden');
                    ui.activeAssessTab = item.pupils ? 'pupil' : ((item.painScore !== null && item.painScore !== undefined && item.painScore !== '') || formatLopqrstText(ui.lopqrst) ? 'pain' : (item.temp ? 'temp' : 'hstix'));
                    updateAssessTabUI();
                    setActivePartTab('part4', false);
                    renderAssessmentReport();
                    el('assessmentPanelDrawer').scrollIntoView({ behavior: 'smooth', block: 'start' });
                    break;
                }
                case 'cancel-assessment-edit':
                    resetAssessmentForm();
                    renderAssessmentReport();
                    showToast('Assessment edit cancelled');
                    break;
                case 'del-assessment':
                    if (idx >= 0 && idx < state.assessmentItems.length) {
                        if (ui.editingAssessmentIdx !== null) resetAssessmentForm();
                        state.assessmentItems.splice(idx, 1);
                        renderAssessmentMiniList();
                        flushReportRender();
                        flushSave(true);
                        showToast('Assessment entry removed');
                    }
                    break;
                case 'toggle-dcap': {
                    const i = ui.selectedDcaps.indexOf(val);
                    if (i >= 0) ui.selectedDcaps.splice(i, 1);
                    else ui.selectedDcaps.push(val);
                    updateInjuryMappingUI();
                    break;
                }
                case 'set-fracture-type':
                    ui.selectedFractureType = (ui.selectedFractureType === val) ? '' : val;
                    updateInjuryDetailChipSelection();
                    break;
                case 'set-amputation-type':
                    ui.selectedAmputationType = (ui.selectedAmputationType === val) ? '' : val;
                    updateInjuryDetailChipSelection();
                    break;
                case 'set-injury-detail-preset': {
                    const targetId = btn.getAttribute('data-target');
                    const inp = el(targetId);
                    if (!inp) break;
                    inp.value = (inp.value.trim() === val) ? '' : val;
                    updateInjuryDetailChipSelection();
                    break;
                }
                case 'add-injury': {
                    if (!ui.selectedInjuryZone) {
                        showToast('Please select a body part first.', true);
                        break;
                    }
                    if (ui.selectedDcaps.length === 0) {
                        showToast('Please select at least one injury type.', true);
                        break;
                    }
                    const sel = ui.selectedDcaps;
                    const hasFracture = sel.includes('Fracture');
                    const hasWound = sel.some((v) => ['Laceration', 'Abrasion', 'Avulsion', 'Penetration', 'Contusion'].includes(v));
                    const hasBurn = sel.includes('Burn');
                    const hasAmputation = sel.includes('Amputation');
                    const hasImpaled = sel.includes('Impaled Object');
                    const entry = {
                        part: ui.selectedInjuryZone,
                        injuries: sel.slice(),
                        fractureType: hasFracture ? ui.selectedFractureType : '',
                        amputationType: hasAmputation ? ui.selectedAmputationType : '',
                        size: (hasWound && el('injurySizeInput')) ? el('injurySizeInput').value.trim() : '',
                        burnDepth: (hasBurn && el('injuryBurnDepthInput')) ? el('injuryBurnDepthInput').value.trim() : '',
                        impaledDesc: (hasImpaled && el('injuryImpaledInput')) ? el('injuryImpaledInput').value.trim() : '',
                        note: el('injuryNoteInput') ? el('injuryNoteInput').value.trim() : ''
                    };
                    const wasEdit = ui.editingInjuryIdx;
                    if (wasEdit !== null && wasEdit >= 0 && wasEdit < state.injuryItems.length) {
                        state.injuryItems[wasEdit] = entry;
                    } else {
                        state.injuryItems.push(entry);
                    }
                    dismissUndoBanner();
                    resetInjuryForm();
                    renderInjuryMiniList();
                    updateTraumaEquipUI();
                    flushReportRender();
                    flushSave(true);
                    showToast(wasEdit !== null ? 'Injury updated' : 'Injury added');
                    break;
                }
                case 'edit-injury': {
                    if (idx < 0 || idx >= state.injuryItems.length) break;
                    const item = state.injuryItems[idx];
                    ui.editingInjuryIdx = idx;
                    state.traumaPanelOpen = true;
                    updateInterventionPanelsUI();
                    ui.selectedInjuryZone = item.part || '';
                    ui.selectedDcaps = Array.isArray(item.injuries) ? item.injuries.map(stripDcapPrefix) : [];
                    ui.selectedFractureType = item.fractureType || '';
                    ui.selectedAmputationType = item.amputationType || '';
                    if (el('injurySizeInput')) el('injurySizeInput').value = item.size || '';
                    if (el('injuryBurnDepthInput')) el('injuryBurnDepthInput').value = item.burnDepth || '';
                    if (el('injuryImpaledInput')) el('injuryImpaledInput').value = item.impaledDesc || '';
                    if (el('injuryNoteInput')) el('injuryNoteInput').value = item.note || '';
                    el('btnAddInjury').innerHTML = '<span>💾 Update Injury</span>';
                    el('btnCancelInjuryEdit').classList.remove('hidden');
                    updateInjuryMappingUI();
                    setActivePartTab('part4', false);
                    renderTraumaReport();
                    el('traumaPanelDrawer').scrollIntoView({ behavior: 'smooth', block: 'start' });
                    break;
                }
                case 'cancel-injury-edit':
                    resetInjuryForm();
                    renderTraumaReport();
                    showToast('Injury edit cancelled');
                    break;
                case 'del-injury':
                    if (idx >= 0 && idx < state.injuryItems.length) {
                        if (ui.editingInjuryIdx !== null) resetInjuryForm();
                        state.injuryItems.splice(idx, 1);
                        renderInjuryMiniList();
                    updateTraumaEquipUI();
                        flushReportRender();
                        flushSave(true);
                        showToast('Injury removed');
                    }
                    break;
                case 'select-equip': {
                    const existIdx = ui.selectedEquips.indexOf(val);
                    if (existIdx >= 0) {
                        ui.selectedEquips.splice(existIdx, 1);
                    } else {
                        ui.selectedEquips.push(val);
                        if (val === 'Pelvic Binder') {
                            ui.selectedEquipZone = 'Pelvis';
                        } else if (val === 'Cervical Collar') {
                            ui.selectedEquipZone = 'Neck';
                        }
                    }
                    updateTraumaEquipUI();
                    break;
                }
                case 'add-equip': {
                    if (ui.selectedEquips.length === 0) {
                        showToast('Please select at least one trauma equipment.', true);
                        break;
                    }
                    const needsSite = ui.selectedEquips.some((eq) => !NO_SITE_EQUIPMENT.includes(eq));
                    if (needsSite && !ui.selectedEquipZone) {
                        showToast('Please select an injured / application site first (except Vacuum Mattress).', true);
                        break;
                    }
                    const tRaw = el('equipTimeInput').value.trim();
                    let tStr = nowHHMM();
                    if (tRaw !== '') {
                        const fmt = formatFourDigitTime(tRaw);
                        if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(fmt)) {
                            showToast('Invalid time format.', true);
                            break;
                        }
                        tStr = fmt;
                    }
                    const wasEdit = ui.editingEquipIdx;
                    if (wasEdit !== null && wasEdit >= 0 && wasEdit < state.traumaItems.length) {
                        const firstEq = ui.selectedEquips[0];
                        const bypassFirst = NO_SITE_EQUIPMENT.includes(firstEq);
                        state.traumaItems[wasEdit] = {
                            time: tStr,
                            equipment: firstEq,
                            site: bypassFirst ? 'N/A' : ui.selectedEquipZone
                        };
                        for (let k = 1; k < ui.selectedEquips.length; k++) {
                            const extraEq = ui.selectedEquips[k];
                            const bypassExtra = NO_SITE_EQUIPMENT.includes(extraEq);
                            state.traumaItems.push({
                                time: tStr,
                                equipment: extraEq,
                                site: bypassExtra ? 'N/A' : ui.selectedEquipZone
                            });
                        }
                    } else {
                        ui.selectedEquips.forEach((eq) => {
                            const bypass = NO_SITE_EQUIPMENT.includes(eq);
                            state.traumaItems.push({
                                time: tStr,
                                equipment: eq,
                                site: bypass ? 'N/A' : ui.selectedEquipZone
                            });
                        });
                    }
                    dismissUndoBanner();
                    const addedCount = ui.selectedEquips.length;
                    resetEquipForm();
                    renderTraumaMiniList();
                    flushReportRender();
                    flushSave(true);
                    showToast(wasEdit !== null ? 'Equipment updated' : (addedCount > 1 ? (addedCount + ' equipment items added') : 'Equipment added'));
                    break;
                }
                case 'edit-equip': {
                    if (idx < 0 || idx >= state.traumaItems.length) break;
                    const item = state.traumaItems[idx];
                    ui.editingEquipIdx = idx;
                    state.traumaPanelOpen = true;
                    updateInterventionPanelsUI();
                    ui.selectedEquips = item.equipment ? [item.equipment] : [];
                    ui.selectedEquipZone = (item.site && item.site !== 'N/A' && item.site !== 'Not specified') ? item.site : '';
                    el('equipTimeInput').value = item.time || '';
                    el('btnAddEquip').innerHTML = '<span>💾 Update Equipment</span>';
                    el('btnCancelEquipEdit').classList.remove('hidden');
                    updateTraumaEquipUI();
                    setActivePartTab('part4', false);
                    renderTraumaReport();
                    el('equipTimeInput').scrollIntoView({ behavior: 'smooth', block: 'center' });
                    break;
                }
                case 'cancel-equip-edit':
                    resetEquipForm();
                    renderTraumaReport();
                    showToast('Equipment edit cancelled');
                    break;
                case 'del-equip':
                    if (idx >= 0 && idx < state.traumaItems.length) {
                        if (ui.editingEquipIdx !== null) resetEquipForm();
                        state.traumaItems.splice(idx, 1);
                        renderTraumaMiniList();
                        flushReportRender();
                        flushSave(true);
                        showToast('Equipment removed');
                    }
                    break;
                case 'select-drug':
                    selectAcmoDrug(val);
                    break;
                case 'set-dose-preset':
                    el('drugDoseInput').value = val;
                    document.querySelectorAll('#drugDosePresetChips .preset-btn').forEach((b) => {
                        b.classList.toggle('selected', b.getAttribute('data-val') === val);
                    });
                    break;
                case 'set-hb-gauge':
                    ui.hbGauge = (ui.hbGauge === val) ? '' : val;
                    updateHbDetailsUI();
                    syncHbDoseInput();
                    break;
                case 'set-hb-site':
                    ui.hbSite = (ui.hbSite === val) ? '' : val;
                    updateHbDetailsUI();
                    syncHbDoseInput();
                    break;
                case 'select-route':
                    setDrugRouteUI(val);
                    break;
                case 'submit-drug': {
                    const name = el('drugNameInput').value.trim();
                    const dose = el('drugDoseInput').value.trim();
                    const route = el('drugRouteInput').value.trim();
                    const tRaw = el('drugTimeInput').value.trim();
                    if (!name) {
                        showToast('Please select or enter a drug name.', true);
                        break;
                    }
                    let tStr = nowHHMM();
                    if (tRaw !== '') {
                        const fmt = formatFourDigitTime(tRaw);
                        if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(fmt)) {
                            showToast('Invalid time format.', true);
                            break;
                        }
                        tStr = fmt;
                    }
                    const entry = {
                        time: tStr,
                        name: name,
                        dose: dose || '—',
                        route: route || '—',
                        hbGauge: ui.selectedDrugKey === 'hb' ? ui.hbGauge : '',
                        hbSite: ui.selectedDrugKey === 'hb' ? ui.hbSite : ''
                    };
                    const wasEdit = ui.editingDrugIdx;
                    if (wasEdit !== null && wasEdit >= 0 && wasEdit < state.drugItems.length) {
                        state.drugItems[wasEdit] = entry;
                    } else {
                        state.drugItems.push(entry);
                    }
                    dismissUndoBanner();
                    resetDrugForm();
                    renderDrugMiniList();
                    flushReportRender();
                    flushSave(true);
                    showToast(wasEdit !== null ? 'Drug updated' : 'Drug logged at ' + tStr);
                    break;
                }
                case 'edit-drug': {
                    if (idx < 0 || idx >= state.drugItems.length) break;
                    const item = state.drugItems[idx];
                    ui.editingDrugIdx = idx;
                    state.medicalPanelOpen = true;
                    updateInterventionPanelsUI();
                    el('drugNameInput').value = item.name;
                    el('drugDoseInput').value = item.dose === '—' ? '' : item.dose;
                    setDrugRouteUI(item.route === '—' ? '' : item.route);
                    el('drugTimeInput').value = item.time;
                    if (item.hbGauge || item.hbSite || /heparin block/i.test(item.name)) {
                        ui.selectedDrugKey = 'hb';
                        ui.hbGauge = item.hbGauge || '';
                        ui.hbSite = item.hbSite || '';
                        document.querySelectorAll('#acmoDrugPresets .preset-btn').forEach((b) => {
                            b.classList.toggle('selected', b.getAttribute('data-val') === 'hb');
                        });
                        el('drugDosePresetChips').innerHTML = '';
                        el('drugDosePresetChips').classList.add('hidden');
                    } else {
                        ui.selectedDrugKey = '';
                        ui.hbGauge = '';
                        ui.hbSite = '';
                    }
                    updateHbDetailsUI();
                    el('btnAddDrug').innerHTML = '<span>💾 Update Drug</span>';
                    el('btnCancelDrugEdit').classList.remove('hidden');
                    setActivePartTab('part4', false);
                    renderMedicalReport();
                    el('medicalPanelDrawer').scrollIntoView({ behavior: 'smooth', block: 'start' });
                    break;
                }
                case 'cancel-drug-edit':
                    resetDrugForm();
                    renderMedicalReport();
                    showToast('Drug edit cancelled');
                    break;
                case 'del-drug':
                    if (idx >= 0 && idx < state.drugItems.length) {
                        if (ui.editingDrugIdx !== null) resetDrugForm();
                        state.drugItems.splice(idx, 1);
                        renderDrugMiniList();
                        flushReportRender();
                        flushSave(true);
                        showToast('Drug removed');
                    }
                    break;
                case 'export-png':
                    exportImagePNG();
                    break;
                case 'export-pdf':
                    exportReportPDF();
                    break;
                case 'toggle-moi-quick':
                    ui.moiQuickOpen = !ui.moiQuickOpen;
                    renderMoiQuickUI();
                    break;
                case 'select-moi-cat':
                    ui.selectedMoiCat = (ui.selectedMoiCat === val) ? '' : val;
                    renderMoiQuickUI();
                    break;
                case 'close-moi-cat':
                    ui.selectedMoiCat = '';
                    renderMoiQuickUI();
                    break;
                case 'toggle-moi-item': {
                    const inp = el('chiefComplaint');
                    let parts = inp.value.split('/').map((s) => s.trim()).filter(Boolean);
                    const existIdx = parts.findIndex((p) => p.toLowerCase() === val.toLowerCase());
                    if (existIdx >= 0) parts.splice(existIdx, 1);
                    else parts.push(val);
                    inp.value = parts.join(' / ');
                    renderMoiQuickUI();
                    scheduleReportRender();
                    scheduleDebouncedSave();
                    break;
                }
                case 'toggle-sample-builder':
                    ui.sampleOpen = !ui.sampleOpen;
                    updateSampleChipsUI();
                    break;
                case 'toggle-sample-chip': {
                    const part = btn.getAttribute('data-part');
                    if (!ui.sample[part]) break;
                    const idxS = ui.sample[part].indexOf(val);
                    if (idxS >= 0) ui.sample[part].splice(idxS, 1);
                    else ui.sample[part].push(val);
                    updateSampleChipsUI();
                    syncSampleToSummaryInput();
                    break;
                }
                case 'clear-sample':
                    ui.sample = { P: [] };
                    el('caseSummary').value = '';
                    updateSampleChipsUI();
                    scheduleReportRender();
                    scheduleDebouncedSave();
                    break;
                case 'open-atmist':
                    openAtmistModal();
                    break;
                case 'close-atmist':
                    el('atmistModal').classList.add('hidden');
                    break;
                case 'atmist-backdrop':
                    if (e.target === btn) el('atmistModal').classList.add('hidden');
                    break;
                case 'copy-atmist': {
                    const txt = el('atmistPlainText').value;
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(txt).then(
                            () => showToast('ATMIST handover copied'),
                            () => { el('atmistPlainText').select(); document.execCommand('copy'); showToast('ATMIST handover copied'); }
                        );
                    } else {
                        el('atmistPlainText').select();
                        document.execCommand('copy');
                        showToast('ATMIST handover copied');
                    }
                    break;
                }
                case 'open-json-modal':
                    openJsonExportModal();
                    break;
                case 'close-json-modal':
                    if (el('jsonExportModal')) el('jsonExportModal').classList.add('hidden');
                    break;
                case 'json-backdrop':
                    if (e.target === btn && el('jsonExportModal')) el('jsonExportModal').classList.add('hidden');
                    break;
                case 'copy-json': {
                    const ta = el('jsonPayloadText');
                    const txt = ta ? ta.value : JSON.stringify(buildStructuredExportPayload(), null, 2);
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(txt).then(
                            () => showToast('Structured JSON copied'),
                            () => { if (ta) { ta.select(); document.execCommand('copy'); } showToast('Structured JSON copied'); }
                        );
                    } else if (ta) {
                        ta.select();
                        document.execCommand('copy');
                        showToast('Structured JSON copied');
                    }
                    break;
                }
                case 'download-json':
                    downloadStructuredJson();
                    break;
                case 'import-json-trigger': {
                    const inp = el('jsonImportInput');
                    if (inp) { inp.value = ''; inp.click(); }
                    break;
                }
                case 'open-clear-modal':
                    el('clearModal').classList.remove('hidden');
                    break;
                case 'close-clear-modal':
                    el('clearModal').classList.add('hidden');
                    break;
                case 'confirm-clear-all':
                    executeClearAll();
                    break;
            }
        }

        function bindInputEvents() {
            // Live highlight of the centred wheel value (scroll doesn't bubble → capture)
            document.addEventListener('scroll', (e) => {
                const t = e.target;
                if (!t || !t.classList || !t.classList.contains('wheel-viewport')) return;
                if (t._initDone && pickerState && pickerState.mode === 'wheel') {
                    const colId = t.getAttribute('data-col');
                    if (colId) pickerState.touchedCols.add(colId);
                    scheduleWheelAutoCommit();
                }
                if (t._raf) return;
                t._raf = requestAnimationFrame(() => { t._raf = 0; refreshWheelActive(t); });
            }, true);

            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape' && pickerState) closePicker();
            });

            document.addEventListener('keydown', (e) => {
                const t = e.target;
                if (!t || t.tagName !== 'INPUT') return;
                const allowed = ['Backspace', 'Delete', 'Tab', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
                if (allowed.includes(e.key) || e.ctrlKey || e.metaKey) return;

                if (t.classList.contains('digits-only')) {
                    if (!/^[0-9]$/.test(e.key)) e.preventDefault();
                } else if (t.classList.contains('decimal-only')) {
                    if (e.key === '.') {
                        if (t.value.includes('.')) e.preventDefault();
                    } else if (!/^[0-9]$/.test(e.key)) {
                        e.preventDefault();
                    }
                } else if (t.hasAttribute('data-time-field')) {
                    if (!/^[0-9:]$/.test(e.key)) e.preventDefault();
                }
            });

            document.addEventListener('change', (e) => {
                const t = e.target;
                if (!t) return;
                if (t.id === 'o2Equip') {
                    syncO2FlowDropdown(t.value, '');
                } else if (t.id === 'tempRoute') {
                    updateTempAssessStatusUI();
                } else if (t.id === 'jsonImportInput' && t.files && t.files[0]) {
                    importStructuredJsonFile(t.files[0]);
                }
            });

            document.addEventListener('input', (e) => {
                const t = e.target;
                if (!t) return;

                if (t.classList.contains('digits-only')) {
                    let clean = t.value.replace(/[^0-9]/g, '');
                    const max = t.getAttribute('data-max');
                    if (max && clean !== '' && Number(clean) > Number(max)) clean = max;
                    t.value = clean;
                } else if (t.classList.contains('decimal-only')) {
                    let v = t.value.replace(/[^0-9.]/g, '');
                    const parts = v.split('.');
                    if (parts.length > 2) v = parts[0] + '.' + parts.slice(1).join('');
                    t.value = v;
                } else if (t.hasAttribute('data-time-field')) {
                    t.value = formatFourDigitTime(t.value);
                }

                if (t.id === 'sys' || t.id === 'dia' || t.id === 'hr') {
                    updateLiveMapUI();
                } else if (t.id === 'gcsCustomInput') {
                    updateGcsUI();
                    updateAirwayUI();
                } else if (t.id === 'drugRouteInput') {
                    const cur = t.value.trim();
                    document.querySelectorAll('#drugRouteButtons .preset-btn').forEach((b) => {
                        b.classList.toggle('selected', b.getAttribute('data-val') === cur);
                    });
                }

                if (t.id === 'hstixInput') {
                    updateHstixStatusUI();
                } else if (t.id === 'lopqrstFreeL') {
                    const locs = getCombinedPainLocations();
                    const pill = el('painSelectedSitePill');
                    if (pill) {
                        pill.innerText = 'Location: ' + (locs.length ? locs.join(', ') : 'None');
                        pill.classList.toggle('injury-pill', locs.length > 0);
                    }
                    updatePainScoreUI();
                } else if (t.id === 'temp') {
                    updateTempAssessStatusUI();
                } else if (t.id === 'injurySizeInput' || t.id === 'injuryBurnDepthInput') {
                    updateInjuryDetailChipSelection();
                }

                if (t.hasAttribute('data-meta-input') || t.getAttribute('data-time-field') === 'meta') {
                    if (t.id === 'calloutLocation') updateLocationPresetUI();
                    if (t.id === 'allergyStatus') updateAllergyPresetUI();
                    if (t.id === 'patientAge') updatePediatricBannerUI();
                    if (t.id === 'chiefComplaint') renderMoiQuickUI();
                    scheduleReportRender();
                    scheduleDebouncedSave();
                }
            });

            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'hidden') flushSave(false);
            });
            window.addEventListener('pagehide', () => flushSave(false));
        }

        window._gfsOnArrestModeChange = function() { flushReportRender(); };
        window._gfsOnRosc = function() {
            setActivePartTab('part3', false);
            const anchor = el('postRoscVitalsAnchor') || el('part3Section');
            if (anchor) {
                try { anchor.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { anchor.scrollIntoView(); }
                if (anchor.focus) { try { anchor.focus({ preventScroll: true }); } catch (e2) {} }
            }
            return true;
        };

        /* 14. BOOTSTRAP */
        document.addEventListener('DOMContentLoaded', () => {
            document.addEventListener('click', handleDelegatedClick);


            bindInputEvents();

            updateClock();
            setInterval(updateClock, 15000);

            buildPupilSizeButtons();
            syncO2FlowDropdown('Room Air (RA)', '');
            initThemeMode();
            syncAppViewportHeight();
            window.addEventListener('resize', syncAppViewportHeight);
            window.addEventListener('orientationchange', () => setTimeout(syncAppViewportHeight, 120));
            if (window.visualViewport) {
                window.visualViewport.addEventListener('resize', syncAppViewportHeight);
                window.visualViewport.addEventListener('scroll', syncAppViewportHeight);
            }
            hydrateFromStorage();
            applyStateToInputs();
            setActivePartTab(ui.activePartTab, false);
            syncDrawersUI();
            updateAvpuUI();
            updateAirwayUI();
            updateGcsUI();
            updatePupilsUI();
            updateLiveMapUI();
            updateQualityButtons();
            updateInjuryMappingUI();
            updateTraumaEquipUI();
            flushReportRender();

            scheduleIdlePrewarm();
            registerServiceWorker();
        });
    })();
