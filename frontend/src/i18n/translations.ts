export type LanguageCode = 'en' | 'hi' | 'kn' | 'ta';

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  speechLang: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', speechLang: 'en-IN' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', speechLang: 'hi-IN' },
  { code: 'kn', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', speechLang: 'kn-IN' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', speechLang: 'ta-IN' },
];

export interface TranslationDict {
  nav: {
    tagline: string;
    demoMode: string;
    commuterMap: string;
    reportHazard: string;
    aiDetection: string;
    volunteer: string;
    ngoOps: string;
    agentAi: string;
    admin: string;
    settings: string;
    signInDemo: string;
    signOut: string;
    languageLabel: string;
  };
  landing: {
    languagePickerLabel: string;
    badge: string;
    heroTitleLead: string;
    heroTitleAccent: string;
    heroSubtitle: string;
    ctaMap: string;
    ctaNgo: string;
    ctaAgent: string;
    ctaDemoSwitcher: string;
    snapshotTitle: string;
    demoDataBadge: string;
    riskScoreLabel: string;
    resolvedBadge: string;
    zeroRiskLabel: string;
    snapshot1Title: string;
    snapshot1Sub: string;
    snapshot2Title: string;
    snapshot2Sub: string;
    snapshot3Title: string;
    snapshot3Sub: string;
    disclaimer: string;
    pillar1Title: string;
    pillar1Desc: string;
    pillar2Title: string;
    pillar2Desc: string;
    pillar3Title: string;
    pillar3Desc: string;
    pillar4Title: string;
    pillar4Desc: string;
  };
  map: {
    routeNavigation: string;
    reportHazard: string;
    sourceLabel: string;
    destinationLabel: string;
    findRoutes: string;
    analysing: string;
    aheadVoiceWarnings: string;
    simulateNextAlert: string;
    corridorSummary: string;
    mapLayersTitle: string;
    allCategories: string;
    riskCorridors: string;
    accidentZones: string;
    showResolved: string;
    noHazardsOnRoute: string;
    allAlerted: string;
  };
  settings: {
    pageTitle: string;
    displayName: string;
    primaryCity: string;
    languageLabel: string;
    languageHelp: string;
    enableVoice: string;
    testVoice: string;
    savePreferences: string;
    savedLocal: string;
    savedServer: string;
  };
  voice: {
    sampleAlert: string;
    noHazards: string;
    corridorClear: string;
  };
}

export const TRANSLATIONS: Record<LanguageCode, TranslationDict> = {
  en: {
    nav: {
      tagline: 'Know the road before you ride',
      demoMode: 'Demo Mode',
      commuterMap: 'Commuter Map',
      reportHazard: 'Report Hazard',
      aiDetection: 'AI Detection',
      volunteer: 'Volunteer',
      ngoOps: 'NGO Ops',
      agentAi: 'Agent AI',
      admin: 'Admin',
      settings: 'Settings',
      signInDemo: 'Sign in / Demo Roles',
      signOut: 'Sign out',
      languageLabel: 'Language',
    },
    landing: {
      languagePickerLabel: 'Language',
      badge: 'AI-Powered Road Intelligence & Safety Navigation',
      heroTitleLead: 'Know the road',
      heroTitleAccent: 'before you ride.',
      heroSubtitle:
        'RouteIQ combines OpenStreetMap routing, explainable road-condition risk scoring, computer vision hazard detection, an autonomous Hazard Intelligence Agent with human-in-the-loop approvals, and an NGO repair workflow in one unified platform.',
      ctaMap: 'Open Commuter Map',
      ctaNgo: 'NGO & Volunteer Mode',
      ctaAgent: 'Hazard Intelligence Agent',
      ctaDemoSwitcher: 'Demo Role Switcher',
      snapshotTitle: 'Live Corridor Snapshot • Bengaluru Demo',
      demoDataBadge: 'DEMO DATA',
      riskScoreLabel: 'Risk Score',
      resolvedBadge: 'RESOLVED',
      zeroRiskLabel: '0 Active Risk',
      snapshot1Title: '80 Feet Road, Koramangala',
      snapshot1Sub: 'Critical Pothole • 6 confirmations',
      snapshot2Title: 'Silk Board Service Rd',
      snapshot2Sub: 'Waterlogging • Inspection Assigned',
      snapshot3Title: 'SV Road Metro Stretch',
      snapshot3Sub: 'Cold-mix asphalt repair verified',
      disclaimer:
        'Road-condition scores reflect reported hazard severity, frequency, verification, and recency. They do not represent accident probabilities or live traffic speeds.',
      pillar1Title: 'Hazard-Aware Routing',
      pillar1Desc:
        'Compare OpenStreetMap/OSRM route alternatives by distance, estimated travel time, and known road hazards along the corridor.',
      pillar2Title: 'Hands-Free Voice Warnings',
      pillar2Desc:
        'Configurable browser Speech Synthesis alerts warn riders before potholes, waterlogging, and unmarked bumps without repeating alerts.',
      pillar3Title: 'YOLO + OpenCV Analysis',
      pillar3Desc:
        'Modular computer-vision service detects potholes with bounding boxes and transparently falls back to labelled simulation when weights are absent.',
      pillar4Title: '8-Stage NGO Workflow',
      pillar4Desc:
        'From commuter report and AI triage to NGO verification, volunteer inspection assignment, repair evidence, and resolution.',
    },
    map: {
      routeNavigation: 'Route Navigation',
      reportHazard: 'Report Hazard',
      sourceLabel: 'Source (Bengaluru Demo)',
      destinationLabel: 'Destination',
      findRoutes: 'Find Hazard-Aware Routes',
      analysing: 'Analysing Corridor...',
      aheadVoiceWarnings: 'Ahead-on-Route Voice Warnings',
      simulateNextAlert: 'Simulate Next Alert',
      corridorSummary: 'Corridor Summary',
      mapLayersTitle: 'Map Layers & Hazards',
      allCategories: 'All Categories',
      riskCorridors: 'Risk Corridors',
      accidentZones: 'Accident Zones (DEMO)',
      showResolved: 'Show Resolved',
      noHazardsOnRoute: 'No reported hazards on the currently selected route.',
      allAlerted: 'All hazards along this route have already been announced (deduplicated).',
    },
    settings: {
      pageTitle: 'Profile & Safety Alert Settings',
      displayName: 'Display Name',
      primaryCity: 'Primary City',
      languageLabel: 'App & Voice Alert Language',
      languageHelp: 'Changes the interface language and spoken hazard alert voice.',
      enableVoice: 'Enable browser Speech Synthesis voice hazard alerts',
      testVoice: 'Test Voice Alert',
      savePreferences: 'Save Preferences',
      savedLocal: 'Preferences updated locally for this browser session.',
      savedServer: 'Profile and safety alert preferences saved.',
    },
    voice: {
      sampleAlert: 'Warning. Pothole reported ahead on 80 Feet Road.',
      noHazards: 'No reported hazards on the currently selected route.',
      corridorClear: 'No reported hazards along this corridor. Ride attentively.',
    },
  },
  hi: {
    nav: {
      tagline: 'सफर से पहले सड़क को जानें',
      demoMode: 'डेमो मोड',
      commuterMap: 'यात्री मानचित्र',
      reportHazard: 'खतरा रिपोर्ट करें',
      aiDetection: 'AI जांच',
      volunteer: 'स्वयंसेवक',
      ngoOps: 'NGO संचालन',
      agentAi: 'एजेंट AI',
      admin: 'एडमिन',
      settings: 'सेटिंग्स',
      signInDemo: 'साइन इन / डेमो भूमिकाएं',
      signOut: 'साइन आउट',
      languageLabel: 'भाषा',
    },
    landing: {
      languagePickerLabel: 'भाषा चुनें',
      badge: 'AI-संचालित सड़क सुरक्षा और नेविगेशन',
      heroTitleLead: 'सफर से पहले',
      heroTitleAccent: 'सड़क को जानें।',
      heroSubtitle:
        'RouteIQ एक ही प्लेटफॉर्म पर OpenStreetMap रूटिंग, स्पष्ट सड़क जोखिम स्कोरिंग, कंप्यूटर विज़न खतरा पहचान, मानव-अनुमोदन वाला Hazard Intelligence Agent और NGO मरम्मत कार्यप्रवाह को जोड़ता है।',
      ctaMap: 'कम्यूटर मैप खोलें',
      ctaNgo: 'NGO और स्वयंसेवक मोड',
      ctaAgent: 'Hazard Intelligence Agent',
      ctaDemoSwitcher: 'डेमो भूमिका स्विचर',
      snapshotTitle: 'लाइव कॉरिडोर झलक • बेंगलुरु डेमो',
      demoDataBadge: 'डेमो डेटा',
      riskScoreLabel: 'जोखिम स्कोर',
      resolvedBadge: 'हल किया गया',
      zeroRiskLabel: '0 सक्रिय जोखिम',
      snapshot1Title: '80 फीट रोड, कोरमंगला',
      snapshot1Sub: 'गंभीर गड्ढा • 6 पुष्टियां',
      snapshot2Title: 'सिल्क बोर्ड सर्विस रोड',
      snapshot2Sub: 'जलभराव • निरीक्षण सौंपा गया',
      snapshot3Title: 'SV रोड मेट्रो स्ट्रेच',
      snapshot3Sub: 'कोल्ड-मिक्स डामर मरम्मत सत्यापित',
      disclaimer:
        'सड़क-स्थिति स्कोर रिपोर्ट किए गए खतरों की गंभीरता, आवृत्ति, सत्यापन और नवीनता को दर्शाते हैं। ये दुर्घटना की संभावना या लाइव ट्रैफिक गति नहीं बताते।',
      pillar1Title: 'खतरा-जागरूक रूटिंग',
      pillar1Desc:
        'दूरी, अनुमानित यात्रा समय और मार्ग के ज्ञात सड़क खतरों के आधार पर OpenStreetMap/OSRM विकल्पों की तुलना करें।',
      pillar2Title: 'हैंड्स-फ्री वॉयस चेतावनी',
      pillar2Desc:
        'ब्राउज़र स्पीच अलर्ट बिना दोहराव के गड्ढों और अनचिह्नित स्पीड ब्रेकर से पहले सवारों को सचेत करते हैं।',
      pillar3Title: 'YOLO + OpenCV विश्लेषण',
      pillar3Desc:
        'मॉड्यूलर कंप्यूटर विज़न बाउंडिंग बॉक्स के साथ गड्ढों की पहचान करता है और वेट न होने पर लेबल किए गए सिमुलेशन पर जाता है।',
      pillar4Title: '8-चरणीय NGO कार्यप्रवाह',
      pillar4Desc:
        'यात्री रिपोर्ट और AI जांच से लेकर NGO सत्यापन, स्वयंसेवक निरीक्षण, मरम्मत प्रमाण और समाधान तक।',
    },
    map: {
      routeNavigation: 'रूट नेविगेशन',
      reportHazard: 'खतरा रिपोर्ट करें',
      sourceLabel: 'प्रारंभ स्थान (बेंगलुरु डेमो)',
      destinationLabel: 'गंतव्य स्थान',
      findRoutes: 'सुरक्षित मार्ग खोजें',
      analysing: 'मार्ग का विश्लेषण हो रहा है...',
      aheadVoiceWarnings: 'आगे के मार्ग की वॉयस चेतावनी',
      simulateNextAlert: 'अगला अलर्ट चलाएं',
      corridorSummary: 'कॉरिडोर सारांश',
      mapLayersTitle: 'मैप लेयर्स और खतरे',
      allCategories: 'सभी श्रेणियां',
      riskCorridors: 'जोखिम कॉरिडोर',
      accidentZones: 'दुर्घटना क्षेत्र (DEMO)',
      showResolved: 'हल किए गए दिखाएं',
      noHazardsOnRoute: 'वर्तमान चुने गए मार्ग पर कोई रिपोर्ट किया गया खतरा नहीं है।',
      allAlerted: 'इस मार्ग के सभी खतरों की चेतावनी पहले ही दी जा चुकी है।',
    },
    settings: {
      pageTitle: 'प्रोफ़ाइल और सुरक्षा अलर्ट सेटिंग्स',
      displayName: 'प्रदर्शित नाम',
      primaryCity: 'मुख्य शहर',
      languageLabel: 'ऐप और वॉयस अलर्ट भाषा',
      languageHelp: 'इंटरफ़ेस और बोलने वाले वॉयस अलर्ट की भाषा बदलता है।',
      enableVoice: 'ब्राउज़र स्पीच सिंथेसिस वॉयस अलर्ट सक्षम करें',
      testVoice: 'वॉयस अलर्ट जांचें',
      savePreferences: 'प्राथमिकताएं सहेजें',
      savedLocal: 'इस ब्राउज़र सत्र के लिए प्राथमिकताएं स्थानीय रूप से सहेजी गईं।',
      savedServer: 'प्रोफ़ाइल और सुरक्षा अलर्ट प्राथमिकताएं सहेजी गईं।',
    },
    voice: {
      sampleAlert: 'चेतावनी। 80 फीट रोड पर आगे गड्ढे की सूचना है।',
      noHazards: 'वर्तमान चुने गए मार्ग पर कोई रिपोर्ट किया गया खतरा नहीं है।',
      corridorClear: 'इस कॉरिडोर पर कोई रिपोर्ट किया गया खतरा नहीं है। सावधानी से चलें।',
    },
  },
  kn: {
    nav: {
      tagline: 'ಪ್ರಯಾಣಿಸುವ ಮೊದಲು ರಸ್ತೆಯನ್ನು ತಿಳಿಯಿರಿ',
      demoMode: 'ಡೆಮೊ ಮೋಡ್',
      commuterMap: 'ಪ್ರಯಾಣಿಕರ ನಕ್ಷೆ',
      reportHazard: 'ಅಪಾಯ ವರದಿ',
      aiDetection: 'AI ಪತ್ತೆ',
      volunteer: 'ಸ್ವಯಂಸೇವಕ',
      ngoOps: 'NGO ಕಾರ್ಯಾಚರಣೆ',
      agentAi: 'ಏಜೆಂಟ್ AI',
      admin: 'ನಿರ್ವಾಹಕ',
      settings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
      signInDemo: 'ಸೈನ್ ಇನ್ / ಡೆಮೊ ಪಾತ್ರಗಳು',
      signOut: 'ಸೈನ್ ಔಟ್',
      languageLabel: 'ಭಾಷೆ',
    },
    landing: {
      languagePickerLabel: 'ಭಾಷೆ',
      badge: 'AI-ಚಾಲಿತ ರಸ್ತೆ ಮಾಹಿತಿ ಮತ್ತು ಸುರಕ್ಷತಾ ನ್ಯಾವಿಗೇಷನ್',
      heroTitleLead: 'ಪ್ರಯಾಣಿಸುವ ಮೊದಲು',
      heroTitleAccent: 'ರಸ್ತೆಯನ್ನು ತಿಳಿಯಿರಿ.',
      heroSubtitle:
        'RouteIQ ಒಂದೇ ವೇದಿಕೆಯಲ್ಲಿ OpenStreetMap ಮಾರ್ಗದರ್ಶನ, ವಿವರಿಸಬಹುದಾದ ರಸ್ತೆ ಅಪಾಯದ ಅಂಕಗಳು, ಕಂಪ್ಯೂಟರ್ ವಿಷನ್ ಪತ್ತೆ, ಮಾನವ-ಅನುಮೋದಿತ Hazard Intelligence Agent ಮತ್ತು NGO ದುರಸ್ತಿ ಪ್ರಕ್ರಿಯೆಯನ್ನು ಒಗ್ಗೂಡಿಸುತ್ತದೆ.',
      ctaMap: 'ಪ್ರಯಾಣಿಕರ ನಕ್ಷೆ ತೆರೆಯಿರಿ',
      ctaNgo: 'NGO ಮತ್ತು ಸ್ವಯಂಸೇವಕ ಮೋಡ್',
      ctaAgent: 'Hazard Intelligence Agent',
      ctaDemoSwitcher: 'ಡೆಮೊ ಪಾತ್ರ ಬದಲಾವಣೆ',
      snapshotTitle: 'ಲೈವ್ ಕಾರಿಡಾರ್ ಚಿತ್ರಣ • ಬೆಂಗಳೂರು ಡೆಮೊ',
      demoDataBadge: 'ಡೆಮೊ ಡೇಟಾ',
      riskScoreLabel: 'ಅಪಾಯ ಅಂಕ',
      resolvedBadge: 'ಪರಿಹರಿಸಲಾಗಿದೆ',
      zeroRiskLabel: '0 ಸಕ್ರಿಯ ಅಪಾಯ',
      snapshot1Title: '80 ಫೀಟ್ ರೋಡ್, ಕೋರಮಂಗಲ',
      snapshot1Sub: 'ಗಂಭೀರ ಗುಂಡಿ • 6 ದೃಢೀಕರಣಗಳು',
      snapshot2Title: 'ಸಿಲ್ಕ್ ಬೋರ್ಡ್ ಸರ್ವಿಸ್ ರಸ್ತೆ',
      snapshot2Sub: 'ನೀರು ನಿಂತಿದೆ • ಪರಿಶೀಲನೆ ನಿಯೋಜಿಸಲಾಗಿದೆ',
      snapshot3Title: 'SV ರೋಡ್ ಮೆಟ್ರೋ ಮಾರ್ಗ',
      snapshot3Sub: 'ಕೋಲ್ಡ್-ಮಿಕ್ಸ್ ಡಾಂಬರ್ ದುರಸ್ತಿ ದೃಢಪಟ್ಟಿದೆ',
      disclaimer:
        'ರಸ್ತೆ-ಸ್ಥಿತಿ ಅಂಕಗಳು ವರದಿಯಾದ ಅಪಾಯದ ತೀವ್ರತೆ, ಆವರ್ತನ, ಪರಿಶೀಲನೆ ಮತ್ತು ತಾಜಾತನವನ್ನು ಪ್ರತಿಬಿಂಬಿಸುತ್ತವೆ. ಇವು ಅಪಘಾತದ ಸಂಭವನೀಯತೆ ಅಥವಾ ಲೈವ್ ಟ್ರಾಫಿಕ್ ವೇಗವಲ್ಲ.',
      pillar1Title: 'ಅಪಾಯ-ಜಾಗೃತ ಮಾರ್ಗದರ್ಶನ',
      pillar1Desc:
        'ದೂರ, ಅಂದಾಜು ಪ್ರಯಾಣ ಸಮಯ ಮತ್ತು ಮಾರ್ಗದಲ್ಲಿನ ತಿಳಿದ ರಸ್ತೆ ಅಪಾಯಗಳ ಆಧಾರದ ಮೇಲೆ OpenStreetMap/OSRM ಮಾರ್ಗಗಳನ್ನು ಹೋಲಿಕೆ ಮಾಡಿ.',
      pillar2Title: 'ಹ್ಯಾಂಡ್ಸ್-ಫ್ರೀ ಧ್ವನಿ ಎಚ್ಚರಿಕೆಗಳು',
      pillar2Desc:
        'ಬ್ರೌಸರ್ ಧ್ವನಿ ಎಚ್ಚರಿಕೆಗಳು ಪುನರಾವರ್ತನೆ ಇಲ್ಲದೆ ಗುಂಡಿಗಳು ಮತ್ತು ಗುರುತಿಲ್ಲದ ಸ್ಪೀಡ್ ಬ್ರೇಕರ್‌ಗಳ ಮುನ್ನ ಸವಾರರನ್ನು ಎಚ್ಚರಿಸುತ್ತವೆ.',
      pillar3Title: 'YOLO + OpenCV ವಿಶ್ಲೇಷಣೆ',
      pillar3Desc:
        'ಮಾಡ್ಯುಲರ್ ಕಂಪ್ಯೂಟರ್ ವಿಷನ್ ಬೌಂಡಿಂಗ್ ಬಾಕ್ಸ್‌ಗಳೊಂದಿಗೆ ಗುಂಡಿಗಳನ್ನು ಪತ್ತೆಹಚ್ಚುತ್ತದೆ ಮತ್ತು ತೂಕಗಳಿಲ್ಲದಿದ್ದಾಗ ಸಿಮ್ಯುಲೇಶನ್ ಬಳಸುತ್ತದೆ.',
      pillar4Title: '8-ಹಂತದ NGO ಕಾರ್ಯಪ್ರಕ್ರಿಯೆ',
      pillar4Desc:
        'ಪ್ರಯಾಣಿಕರ ವರದಿ ಮತ್ತು AI ಪರಿಶೀಲನೆಯಿಂದ NGO ದೃಢೀಕರಣ, ಸ್ವಯಂಸೇವಕ ತಪಾಸಣೆ, ದುರಸ್ತಿ ಪುರಾವೆ ಮತ್ತು ಪರಿಹಾರದವರೆಗೆ.',
    },
    map: {
      routeNavigation: 'ಮಾರ್ಗ ನ್ಯಾವಿಗೇಷನ್',
      reportHazard: 'ಅಪಾಯ ವರದಿ',
      sourceLabel: 'ಆರಂಭಿಕ ಸ್ಥಳ (ಬೆಂಗಳೂರು ಡೆಮೊ)',
      destinationLabel: 'ಗಮ್ಯಸ್ಥಾನ',
      findRoutes: 'ಸುರಕ್ಷಿತ ಮಾರ್ಗಗಳನ್ನು ಹುಡುಕಿ',
      analysing: 'ಮಾರ್ಗ ವಿಶ್ಲೇಷಿಸಲಾಗುತ್ತಿದೆ...',
      aheadVoiceWarnings: 'ಮುಂದಿನ ಮಾರ್ಗದ ಧ್ವನಿ ಎಚ್ಚರಿಕೆಗಳು',
      simulateNextAlert: 'ಮುಂದಿನ ಎಚ್ಚರಿಕೆ ಕೇಳಿ',
      corridorSummary: 'ಕಾರಿಡಾರ್ ಸಾರಾಂಶ',
      mapLayersTitle: 'ನಕ್ಷೆ ಪದರಗಳು ಮತ್ತು ಅಪಾಯಗಳು',
      allCategories: 'ಎಲ್ಲಾ ವರ್ಗಗಳು',
      riskCorridors: 'ಅಪಾಯ ಕಾರಿಡಾರ್‌ಗಳು',
      accidentZones: 'ಅಪಘಾತ ವಲಯಗಳು (DEMO)',
      showResolved: 'ಪರಿಹರಿಸಿದವು ತೋರಿಸಿ',
      noHazardsOnRoute: 'ಪ್ರಸ್ತುತ ಆಯ್ಕೆಮಾಡಿದ ಮಾರ್ಗದಲ್ಲಿ ಯಾವುದೇ ಅಪಾಯ ವರದಿಯಾಗಿಲ್ಲ.',
      allAlerted: 'ಈ ಮಾರ್ಗದ ಎಲ್ಲಾ ಅಪಾಯಗಳನ್ನು ಈಗಾಗಲೇ ಘೋಷಿಸಲಾಗಿದೆ.',
    },
    settings: {
      pageTitle: 'ಪ್ರೊಫೈಲ್ ಮತ್ತು ಸುರಕ್ಷತಾ ಎಚ್ಚರಿಕೆ ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
      displayName: 'ಪ್ರದರ್ಶನ ಹೆಸರು',
      primaryCity: 'ಮುಖ್ಯ ನಗರ',
      languageLabel: 'ಅಪ್ಲಿಕೇಶನ್ ಮತ್ತು ಧ್ವನಿ ಎಚ್ಚರಿಕೆ ಭಾಷೆ',
      languageHelp: 'ಇಂಟರ್ಫೇಸ್ ಮತ್ತು ಧ್ವನಿ ಎಚ್ಚರಿಕೆಯ ಭಾಷೆಯನ್ನು ಬದಲಾಯಿಸುತ್ತದೆ.',
      enableVoice: 'ಬ್ರೌಸರ್ ಧ್ವನಿ ಅಪಾಯ ಎಚ್ಚರಿಕೆಗಳನ್ನು ಸಕ್ರಿಯಗೊಳಿಸಿ',
      testVoice: 'ಧ್ವನಿ ಎಚ್ಚರಿಕೆ ಪರೀಕ್ಷಿಸಿ',
      savePreferences: 'ಆದ್ಯತೆಗಳನ್ನು ಉಳಿಸಿ',
      savedLocal: 'ಈ ಬ್ರೌಸರ್ ಸೆಷನ್‌ಗೆ ಆದ್ಯತೆಗಳನ್ನು ಸ್ಥಳೀಯವಾಗಿ ನವೀಕರಿಸಲಾಗಿದೆ.',
      savedServer: 'ಪ್ರೊಫೈಲ್ ಮತ್ತು ಸುರಕ್ಷತಾ ಎಚ್ಚರಿಕೆ ಆದ್ಯತೆಗಳನ್ನು ಉಳಿಸಲಾಗಿದೆ.',
    },
    voice: {
      sampleAlert: 'ಎಚ್ಚರಿಕೆ. 80 ಫೀಟ್ ರಸ್ತೆಯಲ್ಲಿ ಮುಂದೆ ಗುಂಡಿ ವರದಿಯಾಗಿದೆ.',
      noHazards: 'ಪ್ರಸ್ತುತ ಆಯ್ಕೆಮಾಡಿದ ಮಾರ್ಗದಲ್ಲಿ ಯಾವುದೇ ಅಪಾಯ ವರದಿಯಾಗಿಲ್ಲ.',
      corridorClear: 'ಈ ಮಾರ್ಗದಲ್ಲಿ ಯಾವುದೇ ಅಪಾಯ ವರದಿಯಾಗಿಲ್ಲ. ಎಚ್ಚರಿಕೆಯಿಂದ ಸವಾರಿ ಮಾಡಿ.',
    },
  },
  ta: {
    nav: {
      tagline: 'பயணிக்கும் முன் சாலையை அறிந்து கொள்ளுங்கள்',
      demoMode: 'டெமோ முறை',
      commuterMap: 'பயணிகள் வரைபடம்',
      reportHazard: 'ஆபத்து புகார்',
      aiDetection: 'AI கண்டறிதல்',
      volunteer: 'தன்னார்வலர்',
      ngoOps: 'NGO செயல்பாடு',
      agentAi: 'ஏஜென்ட் AI',
      admin: 'நிர்வாகம்',
      settings: 'அமைப்புகள்',
      signInDemo: 'உள்நுழைக / டெமோ',
      signOut: 'வெளியேறு',
      languageLabel: 'மொழி',
    },
    landing: {
      languagePickerLabel: 'மொழி',
      badge: 'AI-ஆதாரித சாலை நுண்ணறிவு & பாதுகாப்பு வழிசெலுத்தல்',
      heroTitleLead: 'பயணிக்கும் முன்',
      heroTitleAccent: 'சாலையை அறிந்து கொள்ளுங்கள்.',
      heroSubtitle:
        'RouteIQ ஒரே தளத்தில் OpenStreetMap வழிசெலுத்தல், விளக்கமான சாலை ஆபத்து மதிப்பீடு, கணினிப் பார்வை ஆபத்து கண்டறிதல், மனித ஒப்புதலுடன் கூடிய Hazard Intelligence Agent மற்றும் NGO பழுதுபார்ப்பு செயல்முறையை ஒன்றிணைக்கிறது.',
      ctaMap: 'பயணிகள் வரைபடத்தைத் திறக்கவும்',
      ctaNgo: 'NGO & தன்னார்வலர் முறை',
      ctaAgent: 'Hazard Intelligence Agent',
      ctaDemoSwitcher: 'டெமோ பங்கு மாற்றி',
      snapshotTitle: 'நேரடி சாலை நிலை • பெங்களூரு டெமோ',
      demoDataBadge: 'டெமோ தரவு',
      riskScoreLabel: 'ஆபத்து மதிப்பெண்',
      resolvedBadge: 'தீர்க்கப்பட்டது',
      zeroRiskLabel: '0 செயல் ஆபத்து',
      snapshot1Title: '80 ஃபீட் ரோடு, கோரமங்கலா',
      snapshot1Sub: 'தீவிர குழி • 6 உறுதிப்படுத்தல்கள்',
      snapshot2Title: 'சில்க் போர்டு சர்வீஸ் சாலை',
      snapshot2Sub: 'நீர் தேக்கம் • ஆய்வு ஒதுக்கப்பட்டது',
      snapshot3Title: 'SV ரோடு மெட்ரோ பகுதி',
      snapshot3Sub: 'தார் பழுதுபார்ப்பு சரிபார்க்கப்பட்டது',
      disclaimer:
        'சாலை நிலை மதிப்பெண்கள் புகாரளிக்கப்பட்ட ஆபத்தின் தீவிரம், எண்ணிக்கை, சரிபார்ப்பு மற்றும் கால அளவைப் பிரதிபலிக்கின்றன. இவை விபத்து நிகழ்தகவோ நேரடி போக்குவரத்து வேகமோ அல்ல.',
      pillar1Title: 'ஆபத்து-அறிந்த வழித்தடம்',
      pillar1Desc:
        'தூரம், மதிப்பிடப்பட்ட பயண நேரம் மற்றும் வழியில் உள்ள அறியப்பட்ட சாலை ஆபத்துகளின் அடிப்படையில் OpenStreetMap/OSRM வழிகளை ஒப்பிடுங்கள்.',
      pillar2Title: 'ஹேண்ட்ஸ்-ஃப்ரீ குரல் எச்சரிக்கை',
      pillar2Desc:
        'குழிகள் மற்றும் குறிக்கப்படாத வேகத்தடைகளுக்கு முன் மீண்டும் மீண்டும் ஒலிக்காமல் உலாவி குரல் எச்சரிக்கைகள் எச்சரிக்கின்றன.',
      pillar3Title: 'YOLO + OpenCV பகுப்பாய்வு',
      pillar3Desc:
        'கணினிப் பார்வை பெட்டிகளுடன் குழிகளைக் கண்டறிகிறது; மாதிரி எடைகள் இல்லாதபோது தெளிவான சிமுலேஷனைப் பயன்படுத்துகிறது.',
      pillar4Title: '8-நிலை NGO செயல்முறை',
      pillar4Desc:
        'பயணிகள் புகார் மற்றும் AI பகுப்பாய்விலிருந்து NGO சரிபார்ப்பு, தன்னார்வலர் ஆய்வு, பழுதுபார்ப்பு ஆதாரம் மற்றும் தீர்வு வரை.',
    },
    map: {
      routeNavigation: 'வழிசெலுத்தல்',
      reportHazard: 'ஆபத்து புகார்',
      sourceLabel: 'தொடக்க இடம் (பெங்களூரு டெமோ)',
      destinationLabel: 'சேரும் இடம்',
      findRoutes: 'பாதுகாப்பான வழிகளைக் கண்டறி',
      analysing: 'வழியைப் பகுப்பாய்வு செய்கிறது...',
      aheadVoiceWarnings: 'வழியில் உள்ள குரல் எச்சரிக்கைகள்',
      simulateNextAlert: 'அடுத்த எச்சரிக்கையை இயக்கு',
      corridorSummary: 'வழி சுருக்கம்',
      mapLayersTitle: 'வரைபட அடுக்குகள் & ஆபத்துகள்',
      allCategories: 'அனைத்து வகைகளும்',
      riskCorridors: 'ஆபத்து வழித்தடங்கள்',
      accidentZones: 'விபத்து பகுதிகள் (DEMO)',
      showResolved: 'தீர்க்கப்பட்டதைக் காட்டு',
      noHazardsOnRoute: 'தற்போது தேர்ந்தெடுக்கப்பட்ட வழியில் புகாரளிக்கப்பட்ட ஆபத்துகள் இல்லை.',
      allAlerted: 'இந்த வழியில் உள்ள அனைத்து ஆபத்துகளும் ஏற்கனவே அறிவிக்கப்பட்டுவிட்டன.',
    },
    settings: {
      pageTitle: 'சுயவிவரம் & பாதுகாப்பு எச்சரிக்கை அமைப்புகள்',
      displayName: 'காட்சிப் பெயர்',
      primaryCity: 'முதன்மை நகரம்',
      languageLabel: 'பயன்பாடு & குரல் எச்சரிக்கை மொழி',
      languageHelp: 'இடைமுகம் மற்றும் குரல் எச்சரிக்கை மொழியை மாற்றுகிறது.',
      enableVoice: 'உலாவி குரல் ஆபத்து எச்சரிக்கைகளை இயக்கு',
      testVoice: 'குரல் எச்சரிக்கையைச் சோதி',
      savePreferences: 'விருப்பங்களைச் சேமி',
      savedLocal: 'இந்த உலாவி அமர்வுக்கு விருப்பங்கள் உள்ளூரில் புதுப்பிக்கப்பட்டன.',
      savedServer: 'சுயவிவரம் மற்றும் பாதுகாப்பு எச்சரிக்கை விருப்பங்கள் சேமிக்கப்பட்டன.',
    },
    voice: {
      sampleAlert: 'எச்சரிக்கை. 80 ஃபீட் சாலையில் முன்னால் குழி இருப்பதாகப் புகார் உள்ளது.',
      noHazards: 'தற்போது தேர்ந்தெடுக்கப்பட்ட வழியில் புகாரளிக்கப்பட்ட ஆபத்துகள் இல்லை.',
      corridorClear: 'இந்த வழியில் புகாரளிக்கப்பட்ட ஆபத்துகள் இல்லை. கவனமாகச் செல்லுங்கள்.',
    },
  },
};
