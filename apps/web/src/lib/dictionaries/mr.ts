import type { DictionaryKey } from './en';

// Marathi dictionary. Keys must match en.ts exactly — see dictionaries.ts, which
// checks this at build time via a typed Record rather than a runtime assertion.
const mr: Record<DictionaryKey, string> = {
  'nav.overview': 'डॅशबोर्ड',
  'nav.defects': 'दोष पुनरावलोकन',
  'nav.roads': 'रस्ते जाळे',
  'nav.fleet': 'वाहनताफा आणि उपकरणे',
  'nav.surveys': 'सर्वेक्षण आणि चित्रीकरण',
  'nav.maintenance': 'देखभाल',
  'nav.reports': 'अहवाल विश्लेषण',
  'nav.reportIssue': 'समस्या नोंदवा',
  'nav.settings': 'प्रशासन',
  'nav.cctv': 'सीसीटीव्ही कॅमेरे',
  'nav.coverage': 'सर्वेक्षण व्याप्ती',
  'shell.signOut': 'बाहेर पडा',
  'shell.workspaceConnected': 'कार्यक्षेत्र जोडलेले आहे',
  'shell.refreshWorkspace': 'कार्यक्षेत्र रिफ्रेश करा',
  'shell.openAlerts': 'सूचना उघडा',
  'shell.searchPlaceholder': 'रस्ते किंवा दोष आयडी शोधा…',
  'shell.language': 'भाषा',
  'cctv.heading': 'सीसीटीव्ही कॅमेरे',
  'cctv.subtitle': 'नोंदणीकृत स्थिर कॅमेरे आणि त्यांची जोडणी स्थिती',
  'cctv.noCameras': 'कोणताही स्थिर सीसीटीव्ही कॅमेरा नोंदणीकृत नाही',
  'cctv.noCamerasBody': 'येथे दिसण्यासाठी \'वाहनताफा आणि उपकरणे\' मधून एक नोंदवा.',
  'cctv.noStream': 'थेट प्रक्षेपण स्रोत कॉन्फिगर केलेला नाही',
  'cctv.noStreamBody':
    'RoadWatch अजून कॅमेरा स्ट्रीमिंग गेटवे जोडत नाही. हा कॅमेरा फक्त ओळख आणि स्थितीसाठी नोंदवला आहे.',
  'cctv.nearestRoad': 'सर्वात जवळचा रस्ता',
  'cctv.noLocation': 'स्थान निश्चित नाही',
  'cctv.lastSeen': 'शेवटचे सक्रिय',
  'cctv.neverSeen': 'अद्याप सक्रिय झालेला नाही',
  'coverage.heading': 'सर्वेक्षण व्याप्ती',
  'coverage.subtitle': 'सर्वेक्षण झालेले आणि न झालेले रस्ता विभाग',
  'coverage.noSegments': 'अद्याप कोणतेही रस्ता विभाग नाहीत',
  'coverage.noSegmentsBody': '100 मी विश्लेषण विभाग तयार करण्यासाठी रस्ते आयात करा.',
  'coverage.overall': 'एकूण व्याप्ती',
  'coverage.fullySurveyed': 'पूर्ण सर्वेक्षण झालेले विभाग',
  'coverage.unsurveyed': 'सर्वेक्षण न झालेले विभाग',
  'coverage.filterRoad': 'रस्ता',
  'coverage.filterRegion': 'विभाग',
  'coverage.filterAllRoads': 'सर्व रस्ते',
  'coverage.filterAllRegions': 'सर्व विभाग',
  'coverage.filterSince': 'या तारखेपासून सर्वेक्षण',
  'coverage.dataNote':
    'व्याप्ती टक्केवारी प्रत्येक विभागाच्या नोंदीतून थेट घेतली आहे. RoadWatch अजून ती पूर्ण झालेल्या सर्वेक्षणांवरून आपोआप मोजत नाही, त्यामुळे ही किंमत फक्त त्या विभागासाठी शेवटचे नोंदवलेले मूल्य दाखवते — मग ते हाताने नोंदवलेले असो किंवा प्रात्यक्षिक माहिती.',
  'redaction.status': 'अस्पष्ट (रिडॅक्ट) केलेले नाही',
  'redaction.notice':
    'चेहरा आणि नंबर प्लेट आपोआप अस्पष्ट करण्याची सुविधा अद्याप राबवलेली नाही. हा पुरावा पुनरावलोकन चमूबाहेर शेअर करण्यापूर्वी तपासा.',
};
export default mr;
