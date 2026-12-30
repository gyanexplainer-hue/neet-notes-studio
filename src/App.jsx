import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Upload, FileText, Image as ImageIcon, CheckSquare, Square, Trash2,
  Download, Settings, Grid, Sliders, Sparkles, Eye, ZoomIn, ZoomOut,
  RotateCcw, RotateCw, Search, Layers, Sun, Moon, Contrast, AlertCircle,
  CheckCircle2, ChevronLeft, ChevronRight, Maximize2, Minimize2, Plus,
  ArrowUpDown, Filter, GripVertical, X, FilePlus, Wand2, RefreshCw,
  Printer, ShieldCheck, Info, Layout, Palette, Save, FolderOpen, ArrowRight,
  Menu, Lock, Mail, EyeOff, Home, Zap, Clock, Smartphone, Check, ExternalLink
} from 'lucide-react';

// Dynamically load external libraries (PDF.js and jsPDF) from CDN
const loadScript = (src) => {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
};

// Utility: Parse page range string like "1-3, 5, 7-9" into a Set of 1-based indices
const parsePageRange = (rangeStr, maxPages) => {
  const result = new Set();
  if (!rangeStr || !rangeStr.trim()) return result;
  const parts = rangeStr.split(',');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.includes('-')) {
      const [startStr, endStr] = trimmed.split('-');
      const start = Math.max(1, parseInt(startStr, 10));
      const end = Math.min(maxPages, parseInt(endStr, 10));
      if (!isNaN(start) && !isNaN(end) && start <= end) {
        for (let i = start; i <= end; i++) result.add(i);
      }
    } else {
      const num = parseInt(trimmed, 10);
      if (!isNaN(num) && num >= 1 && num <= maxPages) {
        result.add(num);
      }
    }
  }
  return result;
};

// Intelligent Canvas-based Dark-to-White & Background Optimizer
const processSlideImage = (dataUrl, options = {}) => {
  const {
    bgMode = 'original', // 'original', 'white', 'offwhite', 'lightgrey', 'cream', 'custom', 'darkToWhite'
    customBg = '#ffffff',
    colorMode = 'color', // 'color', 'grayscale', 'bw'
    contrast = 1.0,
    brightness = 1.0,
    smartThreshold = 140,
    preserveDiagrams = true,
  } = options;

  if (bgMode === 'original' && colorMode === 'color' && contrast === 1.0 && brightness === 1.0) {
    return Promise.resolve(dataUrl);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;

      // Sample corners to detect if the slide has a dark background
      const sampleCorners = [
        0,
        (canvas.width - 1) * 4,
        (canvas.height - 1) * canvas.width * 4,
        ((canvas.height - 1) * canvas.width + (canvas.width - 1)) * 4
      ];
      let avgLum = 0;
      sampleCorners.forEach((idx) => {
        avgLum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      });
      avgLum /= sampleCorners.length;
      const isDarkSlide = avgLum < 120;

      // Target RGB for background replacement
      let targetR = 255, targetG = 255, targetB = 255;
      if (bgMode === 'offwhite') { targetR = 249; targetG = 248; targetB = 244; }
      else if (bgMode === 'lightgrey') { targetR = 243; targetG = 244; targetB = 246; }
      else if (bgMode === 'cream') { targetR = 254; targetG = 249; targetB = 231; }
      else if (bgMode === 'custom') {
        const hex = customBg.replace('#', '');
        if (hex.length === 6) {
          targetR = parseInt(hex.substring(0, 2), 16);
          targetG = parseInt(hex.substring(2, 4), 16);
          targetB = parseInt(hex.substring(4, 6), 16);
        }
      }

      for (let i = 0; i < data.length; i += 4) {
        let r = data[i];
        let g = data[i + 1];
        let b = data[i + 2];

        // Calculate luminance & saturation
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const delta = max - min;
        const sat = max === 0 ? 0 : delta / max;

        if (bgMode === 'darkToWhite' || (bgMode !== 'original' && isDarkSlide)) {
          if (isDarkSlide) {
            // Smooth background detection factor (0 = pure dark background, 1 = foreground)
            const bgLow = 28;
            const bgHigh = Math.max(70, smartThreshold * 0.55);

            if (lum <= bgLow && sat < 0.45) {
              // Pure dark background -> clean target white/light
              r = targetR;
              g = targetG;
              b = targetB;
            } else if (preserveDiagrams && sat >= 0.22 && lum > bgLow) {
              // Colored handwriting / chalk / diagrams (yellow, cyan, green, pink, etc.)
              // Keep the hue vivid and blend smoothly with white background
              const alpha = Math.min(1, (lum - bgLow) / (bgHigh - bgLow + 25));
              // Darken bright neon colors slightly so they print crisply on white paper
              const darken = lum > 170 ? 0.68 : 0.85;
              const fgR = Math.round(r * darken);
              const fgG = Math.round(g * darken);
              const fgB = Math.round(b * darken);
              r = Math.round(targetR * (1 - alpha) + fgR * alpha);
              g = Math.round(targetG * (1 - alpha) + fgG * alpha);
              b = Math.round(targetB * (1 - alpha) + fgB * alpha);
            } else {
              // White/grey handwritten text & anti-aliased edges -> smooth dark ink on white
              // Linearly invert luminance with NO jagged cutoff
              const t = Math.max(0, Math.min(1, (lum - bgLow) / (235 - bgLow)));
              const inkStrength = Math.pow(t, 1.15); // slightly crisper text
              const inkVal = Math.round(255 * (1 - inkStrength) + 20 * inkStrength);
              // Blend toward target background color
              r = Math.round((inkVal / 255) * targetR);
              g = Math.round((inkVal / 255) * targetG);
              b = Math.round((inkVal / 255) * targetB);
            }
          } else if (bgMode !== 'darkToWhite') {
            // Light slide background tinting
            if (lum > 235 && sat < 0.15) {
              r = targetR;
              g = targetG;
              b = targetB;
            }
          }
        } else if (bgMode !== 'original' && !isDarkSlide) {
          // Light slide background replacement
          if (lum > 235 && sat < 0.15) {
            r = targetR;
            g = targetG;
            b = targetB;
          }
        }

        // Apply brightness & contrast
        r = ((r / 255 - 0.5) * contrast + 0.5) * 255 * brightness;
        g = ((g / 255 - 0.5) * contrast + 0.5) * 255 * brightness;
        b = ((b / 255 - 0.5) * contrast + 0.5) * 255 * brightness;

        r = Math.max(0, Math.min(255, r));
        g = Math.max(0, Math.min(255, g));
        b = Math.max(0, Math.min(255, b));

        // Color Mode conversion
        if (colorMode === 'grayscale') {
          const gray = 0.299 * r + 0.587 * g + 0.114 * b;
          r = gray; g = gray; b = gray;
        } else if (colorMode === 'bw') {
          const gray = 0.299 * r + 0.587 * g + 0.114 * b;
          const val = gray > 155 ? 255 : 0;
          r = val; g = val; b = val;
        }

        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
      }

      ctx.putImageData(imageData, 0, 0);
      resolve(canvas.toDataURL('image/jpeg', 0.92));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
};

// Generate high-res sample NEET lecture slides so users can test immediately
const generateSampleNEETSlides = () => {
  const templates = [
    {
      title: '1. Cell: The Unit of Life (Dark Mode)',
      subtitle: 'Mitochondria – Powerhouse of the Cell',
      bg: '#0f172a',
      fg: '#f8fafc',
      accent: '#38bdf8',
      points: [
        '• Double-membrane bound organelle (Outer + Inner cristae)',
        '• Site of Aerobic Respiration & ATP synthesis (F0-F1 particles)',
        '• Semi-autonomous: Contains circular DNA & 70S ribosomes',
        '• Matrix enzymes catalyze Krebs Cycle (Citric Acid Cycle)'
      ],
      tag: 'BIOLOGY • NCERT Ch. 8',
      isDark: true
    },
    {
      title: '2. Organic Chemistry: SN1 vs SN2',
      subtitle: 'Nucleophilic Substitution Mechanisms',
      bg: '#18181b',
      fg: '#f4f4f5',
      accent: '#a78bfa',
      points: [
        '• SN1: Unimolecular, 2-step, Carbocation intermediate',
        '• Rate = k[R-X]  |  Reactivity: 3° > 2° > 1° > CH3',
        '• SN2: Bimolecular, 1-step, Transition state (Inversion)',
        '• Rate = k[R-X][Nu-]  |  Favored by polar aprotic solvents'
      ],
      tag: 'CHEMISTRY • Class 12',
      isDark: true
    },
    {
      title: '3. Electrostatics: Gauss’s Law',
      subtitle: 'Electric Flux & Symmetry Applications',
      bg: '#ffffff',
      fg: '#0f172a',
      accent: '#2563eb',
      points: [
        '• Total Flux Φ = ∮ E · dA = q_enclosed / ε₀',
        '• Infinite line charge: E = λ / (2π ε₀ r)',
        '• Infinite plane sheet: E = σ / (2 ε₀)',
        '• Spherical shell (outside): E = kQ / r²  (Inside: E = 0)'
      ],
      tag: 'PHYSICS • High Yield',
      isDark: false
    },
    {
      title: '4. Human Physiology: Cardiac Cycle',
      subtitle: 'ECG Waves & Heart Sounds',
      bg: '#0c1a2b',
      fg: '#e2e8f0',
      accent: '#34d399',
      points: [
        '• Duration of one cardiac cycle = 0.8 sec (72 beats/min)',
        '• P-wave: Atrial depolarization  |  QRS: Ventricular depol.',
        '• T-wave: Ventricular repolarization (End of systole)',
        '• LUB (AV valves close)  • DUB (Semilunar valves close)'
      ],
      tag: 'BIOLOGY • NCERT Ch. 18',
      isDark: true
    },
    {
      title: '5. Laws of Motion: Friction Formulas',
      subtitle: 'Static vs Kinetic Friction Summary',
      bg: '#f8fafc',
      fg: '#1e293b',
      accent: '#e11d48',
      points: [
        '• Limiting friction: f_s(max) = μ_s · N',
        '• Kinetic friction: f_k = μ_k · N  (Usually μ_s > μ_k)',
        '• Angle of Repose (θ): tan(θ) = μ_s',
        '• Acceleration down rough incline: a = g(sinθ - μ_k cosθ)'
      ],
      tag: 'PHYSICS • Class 11',
      isDark: false
    },
    {
      title: '6. Genetics: Mendelian Ratios',
      subtitle: 'Monohybrid, Dihybrid & Exceptions',
      bg: '#1e1b4b',
      fg: '#eef2ff',
      accent: '#fbbf24',
      points: [
        '• Monohybrid Phenotypic = 3:1  |  Genotypic = 1:2:1',
        '• Dihybrid Phenotypic = 9:3:3:1',
        '• Incomplete Dominance (Snapdragon): 1:2:1 (Both)',
        '• Co-dominance: ABO Blood grouping (IA, IB, i)'
      ],
      tag: 'BIOLOGY • NEET Topper Notes',
      isDark: true
    }
  ];

  return templates.map((t, idx) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1280;
    canvas.height = 720;
    const ctx = canvas.getContext('2d');

    // Background
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, 1280, 720);

    // Top Accent Bar
    ctx.fillStyle = t.accent;
    ctx.fillRect(0, 0, 1280, 16);

    // Tag pill
    ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(60, 52, 290, 42);
    ctx.fillStyle = t.accent;
    ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(t.tag, 78, 80);

    // Title
    ctx.fillStyle = t.fg;
    ctx.font = 'bold 52px system-ui, -apple-system, sans-serif';
    ctx.fillText(t.title, 60, 165);

    // Subtitle
    ctx.fillStyle = t.accent;
    ctx.font = '600 32px system-ui, -apple-system, sans-serif';
    ctx.fillText(t.subtitle, 60, 220);

    // Divider
    ctx.strokeStyle = t.isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(60, 250);
    ctx.lineTo(1220, 250);
    ctx.stroke();

    // Bullet Points
    ctx.fillStyle = t.fg;
    ctx.font = '32px system-ui, -apple-system, sans-serif';
    t.points.forEach((pt, i) => {
      ctx.fillText(pt, 60, 325 + i * 78);
    });

    // Simple Schematic Diagram Box on Right
    ctx.strokeStyle = t.accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(940, 285, 280, 320);
    ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(940, 285, 280, 320);

    ctx.beginPath();
    ctx.arc(1080, 425, 70, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = t.accent;
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KEY DIAGRAM', 1080, 560);
    ctx.textAlign = 'left';

    // Slide Number Footer
    ctx.fillStyle = t.isDark ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.4)';
    ctx.font = '20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`NEET Lecture Deck • Slide ${idx + 1}`, 60, 675);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    return {
      id: `sample-${idx + 1}`,
      fileId: 'sample-deck',
      fileName: 'NEET_Sample_Lecture.pdf',
      originalIndex: idx + 1,
      originalDataUrl: dataUrl,
      processedDataUrl: dataUrl,
      text: `${t.title} ${t.subtitle} ${t.points.join(' ')} ${t.tag}`,
      selected: true,
      isDark: t.isDark,
      width: 1280,
      height: 720,
      bgOverride: null
    };
  });
};

// N-Up Presets
const LAYOUT_PRESETS = [
  { label: '1/pg', cols: 1, rows: 1, desc: 'Full Page' },
  { label: '2/pg', cols: 1, rows: 2, desc: 'Detailed' },
  { label: '4/pg', cols: 2, rows: 2, desc: 'Standard' },
  { label: '6/pg', cols: 2, rows: 3, desc: 'Compact' },
  { label: '8/pg', cols: 2, rows: 4, desc: 'Dense' },
  { label: '9/pg', cols: 3, rows: 3, desc: 'Revision' },
  { label: '12/pg', cols: 3, rows: 4, desc: 'Super' },
  { label: '16/pg', cols: 4, rows: 4, desc: 'Micro' },
];

export default function App() {
  // SaaS Navigation & Experience State
  const [view, setView] = useState('intro'); // 'intro' | 'landing' | 'simulator'
  const [introProgress, setIntroProgress] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'signup'
  const [showPassword, setShowPassword] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [authNotice, setAuthNotice] = useState('');

  // Libraries state
  const [libsLoaded, setLibsLoaded] = useState(false);

  // Project / Files / Slides state
  const [projectName, setProjectName] = useState('NEET Biology & Physics Revision');
  const [files, setFiles] = useState([
    { id: 'sample-deck', name: 'NEET_Sample_Lecture.pdf', type: 'sample', pageCount: 6 }
  ]);
  const [activeFileFilter, setActiveFileFilter] = useState('all');
  const [slides, setSlides] = useState([]);

  // History for Undo/Redo
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Selection & Filter controls
  const [searchQuery, setSearchQuery] = useState('');
  const [rangeInput, setRangeInput] = useState('');
  const [draggedIndex, setDraggedIndex] = useState(null);

  // Layout Settings
  const [layout, setLayout] = useState({
    cols: 2,
    rows: 2,
    paperSize: 'a4', // 'a4', 'a3', 'letter'
    orientation: 'portrait', // 'portrait', 'landscape'
    margin: 8, // mm
    gapX: 5, // mm
    gapY: 5, // mm
    showBorder: true,
    borderWidth: 0.3,
    showSlideNumber: true,
    showPageNumber: true,
    showHeader: true,
    headerText: 'NEET Notes Studio • High-Yield Revision Sheet',
  });

  // Image & Background Processing Settings
  const [bgSettings, setBgSettings] = useState({
    bgMode: 'original', // 'original', 'darkToWhite', 'white', 'offwhite', 'lightgrey', 'cream', 'custom'
    customBg: '#ffffff',
    colorMode: 'color', // 'color', 'grayscale', 'bw'
    contrast: 1.05,
    brightness: 1.0,
    smartThreshold: 145,
    preserveDiagrams: true,
  });

  // UI & Preview State
  const [activeTab, setActiveTab] = useState('layout'); // 'layout', 'background', 'export', 'ai'
  const [previewPage, setPreviewPage] = useState(0);
  const [previewZoom, setPreviewZoom] = useState(0.85);
  const [modalSlide, setModalSlide] = useState(null); // for zoom & before/after comparison
  const [showBeforeAfter, setShowBeforeAfter] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processMessage, setProcessMessage] = useState('');
  const [exportProgress, setExportProgress] = useState(0);
  const [toast, setToast] = useState(null);
  const [mobileView, setMobileView] = useState('slides'); // 'slides' | 'preview' | 'settings'

  const fileInputRef = useRef(null);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  // Load PDF.js & jsPDF on mount and initialize sample slides
  useEffect(() => {
    const init = async () => {
      try {
        await Promise.all([
          loadScript('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'),
          loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js')
        ]);
        if (window.pdfjsLib) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc =
            'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }
        setLibsLoaded(true);
      } catch (err) {
        console.error(err);
        showToast('Some PDF libraries failed to load. Image upload & sample mode remain active.', 'error');
      }
      const samples = generateSampleNEETSlides();
      setSlides(samples);
      setHistory([samples]);
      setHistoryIndex(0);
    };
    init();
  }, [showToast]);

  // Smooth ~2.0s Intro Opening Animation -> Landing Page
  useEffect(() => {
    if (view !== 'intro') return;
    const start = Date.now();
    const duration = 2000;
    const timer = setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, Math.round((elapsed / duration) * 100));
      setIntroProgress(pct);
      if (elapsed >= duration) {
        clearInterval(timer);
        setView('landing');
      }
    }, 30);
    return () => clearInterval(timer);
  }, [view]);

  const scrollToSection = (id) => {
    setMobileMenuOpen(false);
    if (view !== 'landing') {
      setView('landing');
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      }, 100);
    } else {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleAuthSubmit = (e) => {
    e.preventDefault();
    if (authMode === 'signup' && authPassword !== authConfirmPassword) {
      setAuthNotice('Passwords do not match.');
      return;
    }
    setAuthNotice(
      'Frontend UI Ready: Connect Firebase Auth or Supabase Auth to enable real secure accounts.'
    );
  };

  // Helper to push slides state to undo history
  const updateSlidesWithHistory = useCallback((newSlides) => {
    setSlides(newSlides);
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIndex + 1);
      return [...sliced.slice(-15), newSlides];
    });
    setHistoryIndex((prev) => Math.min(prev + 1, 15));
  }, [historyIndex]);

  const handleUndo = () => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      setSlides(history[newIndex]);
      showToast('Undid last change');
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      setSlides(history[newIndex]);
      showToast('Redid change');
    }
  };

  // Reprocess slides whenever background settings change
  useEffect(() => {
    if (slides.length === 0) return;
    let cancelled = false;
    const applyProcessing = async () => {
      setIsProcessing(true);
      setProcessMessage('Optimizing slide backgrounds...');
      const updated = await Promise.all(
        slides.map(async (s) => {
          const processed = await processSlideImage(s.originalDataUrl, bgSettings);
          return { ...s, processedDataUrl: processed };
        })
      );
      if (!cancelled) {
        setSlides(updated);
        setIsProcessing(false);
        setProcessMessage('');
      }
    };
    const timer = setTimeout(applyProcessing, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bgSettings.bgMode,
    bgSettings.customBg,
    bgSettings.colorMode,
    bgSettings.contrast,
    bgSettings.brightness,
    bgSettings.smartThreshold,
    bgSettings.preserveDiagrams
  ]);

  // Handle Real File Upload (PDF, JPG, PNG)
  const handleFileUpload = async (fileList) => {
    if (!fileList || fileList.length === 0) return;
    setIsProcessing(true);
    const newlyAddedSlides = [];
    const newlyAddedFiles = [];

    try {
      for (const file of Array.from(fileList)) {
        const fileId = `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        if (file.type === 'application/pdf') {
          if (!window.pdfjsLib) {
            showToast('PDF engine is still loading, please retry in a moment.', 'error');
            continue;
          }
          setProcessMessage(`Reading PDF: ${file.name}...`);
          const arrayBuffer = await file.arrayBuffer();
          const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
          const totalPages = pdf.numPages;

          newlyAddedFiles.push({
            id: fileId,
            name: file.name,
            type: 'pdf',
            pageCount: totalPages
          });

          for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
            setProcessMessage(`Rendering ${file.name}: page ${pageNum}/${totalPages}...`);
            const page = await pdf.getPage(pageNum);
            const viewport = page.getViewport({ scale: 1.6 }); // Crisp high-res render
            const canvas = document.createElement('canvas');
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const ctx = canvas.getContext('2d');
            await page.render({ canvasContext: ctx, viewport }).promise;

            // Extract text for instant OCR/search
            let textContentStr = '';
            try {
              const textContent = await page.getTextContent();
              textContentStr = textContent.items.map((it) => it.str).join(' ');
            } catch (_) {
              textContentStr = '';
            }

            // Detect dark slide by sampling corners
            const cornerPixels = [
              ctx.getImageData(2, 2, 1, 1).data,
              ctx.getImageData(canvas.width - 3, 2, 1, 1).data,
              ctx.getImageData(2, canvas.height - 3, 1, 1).data
            ];
            let lum = 0;
            cornerPixels.forEach((p) => { lum += 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]; });
            const isDark = lum / 3 < 120;

            const originalDataUrl = canvas.toDataURL('image/jpeg', 0.92);
            const processedDataUrl = await processSlideImage(originalDataUrl, bgSettings);

            newlyAddedSlides.push({
              id: `${fileId}-p${pageNum}`,
              fileId,
              fileName: file.name,
              originalIndex: pageNum,
              originalDataUrl,
              processedDataUrl,
              text: textContentStr,
              selected: true,
              isDark,
              width: viewport.width,
              height: viewport.height
            });
          }
        } else if (file.type.startsWith('image/')) {
          setProcessMessage(`Importing image: ${file.name}...`);
          const dataUrl = await new Promise((res) => {
            const reader = new FileReader();
            reader.onload = (e) => res(e.target.result);
            reader.readAsDataURL(file);
          });

          const dims = await new Promise((res) => {
            const img = new Image();
            img.onload = () => res({ w: img.width, h: img.height });
            img.src = dataUrl;
          });

          const processedDataUrl = await processSlideImage(dataUrl, bgSettings);
          newlyAddedFiles.push({
            id: fileId,
            name: file.name,
            type: 'image',
            pageCount: 1
          });
          newlyAddedSlides.push({
            id: `${fileId}-img1`,
            fileId,
            fileName: file.name,
            originalIndex: 1,
            originalDataUrl: dataUrl,
            processedDataUrl,
            text: file.name,
            selected: true,
            isDark: false,
            width: dims.w,
            height: dims.h
          });
        } else if (file.name.endsWith('.ppt') || file.name.endsWith('.pptx')) {
          showToast('Tip: For best vector quality, export PPT/PPTX as PDF first and upload here.', 'info');
        } else {
          showToast(`Unsupported format: ${file.name}`, 'error');
        }
      }

      if (newlyAddedSlides.length > 0) {
        setFiles((prev) => [...prev, ...newlyAddedFiles]);
        updateSlidesWithHistory([...slides, ...newlyAddedSlides]);
        showToast(`Imported ${newlyAddedSlides.length} slides successfully!`, 'success');
      }
    } catch (error) {
      console.error(error);
      showToast(`Error processing file: ${error.message || 'Corrupted or protected file'}`, 'error');
    } finally {
      setIsProcessing(false);
      setProcessMessage('');
    }
  };

  // Filtered slides shown in the left workspace
  const visibleSlides = useMemo(() => {
    return slides.filter((s) => {
      const matchesFile = activeFileFilter === 'all' || s.fileId === activeFileFilter;
      const matchesSearch = !searchQuery.trim() ||
        s.text.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.fileName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(s.originalIndex).includes(searchQuery);
      return matchesFile && matchesSearch;
    });
  }, [slides, activeFileFilter, searchQuery]);

  // Selected slides strictly used for A4 preview & PDF export
  const selectedSlides = useMemo(() => slides.filter((s) => s.selected), [slides]);

  // Pagination calculation
  const slidesPerPage = layout.cols * layout.rows;
  const totalPages = Math.max(1, Math.ceil(selectedSlides.length / slidesPerPage));

  useEffect(() => {
    if (previewPage >= totalPages) setPreviewPage(Math.max(0, totalPages - 1));
  }, [totalPages, previewPage]);

  // Selection actions
  const toggleSlide = (id) => {
    updateSlidesWithHistory(slides.map((s) => (s.id === id ? { ...s, selected: !s.selected } : s)));
  };

  const deleteSlide = (id) => {
    updateSlidesWithHistory(slides.filter((s) => s.id !== id));
    showToast('Slide removed from workspace');
  };

  const selectAll = () => updateSlidesWithHistory(slides.map((s) => ({ ...s, selected: true })));
  const deselectAll = () => updateSlidesWithHistory(slides.map((s) => ({ ...s, selected: false })));
  const invertSelection = () => updateSlidesWithHistory(slides.map((s) => ({ ...s, selected: !s.selected })));
  const selectOdd = () => updateSlidesWithHistory(slides.map((s, idx) => ({ ...s, selected: (idx + 1) % 2 === 1 })));
  const selectEven = () => updateSlidesWithHistory(slides.map((s, idx) => ({ ...s, selected: (idx + 1) % 2 === 0 })));

  const applyPageRange = () => {
    const indices = parsePageRange(rangeInput, slides.length);
    if (indices.size === 0) {
      showToast('Enter a valid range, e.g. 1-3, 5', 'error');
      return;
    }
    updateSlidesWithHistory(slides.map((s, idx) => ({ ...s, selected: indices.has(idx + 1) })));
    showToast(`Selected ${indices.size} slides from range`, 'success');
  };

  // Drag-and-drop reorder
  const handleDropSlide = (targetId) => {
    if (draggedIndex === null) return;
    const fromIdx = slides.findIndex((s) => s.id === draggedIndex);
    const toIdx = slides.findIndex((s) => s.id === targetId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
    const copy = [...slides];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    updateSlidesWithHistory(copy);
    setDraggedIndex(null);
  };

  // Paper dimensions in mm
  const getPaperDims = () => {
    const base = {
      a4: { w: 210, h: 297 },
      a3: { w: 297, h: 420 },
      letter: { w: 215.9, h: 279.4 }
    }[layout.paperSize] || { w: 210, h: 297 };
    return layout.orientation === 'portrait' ? base : { w: base.h, h: base.w };
  };

  // REAL HIGH-QUALITY PDF EXPORT using jsPDF
  const handleExportPDF = async () => {
    if (selectedSlides.length === 0) {
      showToast('Please select at least 1 slide before exporting!', 'error');
      return;
    }
    if (!window.jspdf || !window.jspdf.jsPDF) {
      showToast('PDF generator library is still loading. Please try again.', 'error');
      return;
    }

    try {
      setIsProcessing(true);
      setExportProgress(5);
      setProcessMessage('Initializing print-ready PDF...');

      const { jsPDF } = window.jspdf;
      const dims = getPaperDims();
      const doc = new jsPDF({
        orientation: layout.orientation,
        unit: 'mm',
        format: layout.paperSize,
        compress: true
      });

      const headerSpace = layout.showHeader ? 7 : 0;
      const footerSpace = layout.showPageNumber ? 6 : 0;
      const usableW = dims.w - layout.margin * 2;
      const usableH = dims.h - layout.margin * 2 - headerSpace - footerSpace;

      const cellW = (usableW - layout.gapX * (layout.cols - 1)) / layout.cols;
      const cellH = (usableH - layout.gapY * (layout.rows - 1)) / layout.rows;

      const numPages = Math.ceil(selectedSlides.length / slidesPerPage);

      for (let p = 0; p < numPages; p++) {
        if (p > 0) doc.addPage(layout.paperSize, layout.orientation);

        // Optional Header
        if (layout.showHeader) {
          doc.setFontSize(8.5);
          doc.setTextColor(100, 116, 139);
          doc.text(layout.headerText || projectName, layout.margin, layout.margin + 4);
        }

        const slice = selectedSlides.slice(p * slidesPerPage, (p + 1) * slidesPerPage);

        for (let i = 0; i < slice.length; i++) {
          const slide = slice[i];
          const col = i % layout.cols;
          const row = Math.floor(i / layout.cols);

          const x = layout.margin + col * (cellW + layout.gapX);
          const y = layout.margin + headerSpace + row * (cellH + layout.gapY);

          // Preserve exact aspect ratio inside the cell
          const imgRatio = (slide.width || 16) / (slide.height || 9);
          const cellRatio = cellW / cellH;
          let drawW = cellW;
          let drawH = cellH;
          if (imgRatio > cellRatio) {
            drawH = cellW / imgRatio;
          } else {
            drawW = cellH * imgRatio;
          }
          const offsetX = x + (cellW - drawW) / 2;
          const offsetY = y + (cellH - drawH) / 2;

          // Add Image to PDF
          doc.addImage(slide.processedDataUrl, 'JPEG', offsetX, offsetY, drawW, drawH, undefined, 'FAST');

          // Slide Border
          if (layout.showBorder) {
            doc.setDrawColor(203, 213, 225);
            doc.setLineWidth(layout.borderWidth);
            doc.rect(offsetX, offsetY, drawW, drawH);
          }

          // Original Slide Number badge
          if (layout.showSlideNumber) {
            doc.setFillColor(15, 23, 42);
            doc.rect(offsetX + 1.5, offsetY + 1.5, 7, 4.2, 'F');
            doc.setTextColor(255, 255, 255);
            doc.setFontSize(6.5);
            doc.text(`#${slide.originalIndex}`, offsetX + 2.3, offsetY + 4.6);
          }

          setExportProgress(Math.round(10 + ((p * slidesPerPage + i + 1) / selectedSlides.length) * 85));
        }

        // Page Number Footer
        if (layout.showPageNumber) {
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text(
            `Page ${p + 1} of ${numPages}  •  Generated by NEET Notes Studio`,
            dims.w / 2,
            dims.h - layout.margin + 1,
            { align: 'center' }
          );
        }
      }

      setProcessMessage('Finalizing download...');
      const safeName = projectName.replace(/[^a-z0-9]/gi, '_').toLowerCase() || 'neet_notes';
      doc.save(`${safeName}_${slidesPerPage}up_${layout.paperSize}.pdf`);
      setExportProgress(100);
      showToast(`Exported ${selectedSlides.length} slides across ${numPages} pages!`, 'success');
    } catch (err) {
      console.error(err);
      showToast(`Export failed: ${err.message}`, 'error');
    } finally {
      setTimeout(() => {
        setIsProcessing(false);
        setProcessMessage('');
        setExportProgress(0);
      }, 600);
    }
  };

  // Current dark slide count for AI helper
  const darkSlideCount = useMemo(() => slides.filter((s) => s.isDark).length, [slides]);
  const currentDims = getPaperDims();
  const pageSlides = selectedSlides.slice(previewPage * slidesPerPage, (previewPage + 1) * slidesPerPage);

  // =========================================================================
  // VIEW 1: PREMIUM OPENING INTRO ANIMATION (~2.0s)
  // =========================================================================
  if (view === 'intro') {
    return (
      <div className="min-h-screen w-full bg-[#060913] text-white flex flex-col items-center justify-center relative overflow-hidden px-6">
        {/* Ambient Glowing Orbs */}
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-blue-600/20 rounded-full blur-[120px] animate-pulse" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-violet-600/20 rounded-full blur-[120px] animate-pulse" />

        <div className="relative z-10 flex flex-col items-center text-center max-w-md">
          <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-blue-500 via-indigo-500 to-cyan-400 flex items-center justify-center shadow-[0_0_50px_rgba(59,130,246,0.55)] mb-6 animate-bounce">
            <Sparkles className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight bg-gradient-to-r from-white via-blue-100 to-cyan-300 bg-clip-text text-transparent">
            NEET Notes Studio
          </h1>
          <p className="text-sm sm:text-base text-slate-400 mt-2 font-medium">
            Study Smarter. Create Better Notes.
          </p>

          {/* Progress Bar */}
          <div className="w-56 h-1.5 bg-white/10 rounded-full overflow-hidden mt-8">
            <div
              className="h-full bg-gradient-to-r from-blue-500 via-violet-500 to-cyan-400 transition-all duration-100 rounded-full"
              style={{ width: `${introProgress}%` }}
            />
          </div>
          <button
            onClick={() => setView('landing')}
            className="mt-5 text-[11px] text-slate-500 hover:text-slate-300 transition"
          >
            Skip intro →
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: PREMIUM AI SaaS LANDING PAGE & DASHBOARD
  // =========================================================================
  if (view === 'landing') {
    const features = [
      { icon: CheckSquare, title: 'Smart Slide Selection', desc: 'Select individual slides, ranges (1–10), odd/even pages, or invert selection effortlessly.' },
      { icon: Grid, title: 'Custom Rows & Columns', desc: 'Arrange 1, 2, 4, 6, 8, 9, 12, or 16 slides per page with exact row, column, margin, and gap control.' },
      { icon: Layout, title: 'Multiple Slide Layouts', desc: 'Supports A4, A3, and Letter sizes in both Portrait and Landscape orientations with live preview.' },
      { icon: Sun, title: 'Background Customization', desc: 'Intelligent smooth Dark-to-White conversion preserves colored chalk, diagrams, and readability.' },
      { icon: FileText, title: 'Easy PDF Processing', desc: 'Drag-and-drop PDFs and images processed 100% in your browser for speed and privacy.' },
      { icon: Download, title: 'Clean Notes Export', desc: 'Download crisp, print-ready multi-slide PDFs with optional headers, borders, and page numbers.' },
      { icon: Smartphone, title: 'Mobile-Friendly Workspace', desc: 'Designed to work smoothly across Android phones, iPhones, tablets, laptops, and desktops.' },
      { icon: Clock, title: 'Time-Saving Study Tools', desc: 'Search slide text, drag-and-drop reorder, undo/redo, and save up to 75%+ paper instantly.' },
    ];

    return (
      <div className="min-h-screen bg-[#060913] text-slate-100 font-sans selection:bg-blue-500/30 selection:text-white overflow-x-hidden">
        {/* Background Ambient Gradients */}
        <div className="fixed inset-0 pointer-events-none overflow-hidden">
          <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-blue-600/12 rounded-full blur-[140px]" />
          <div className="absolute top-1/3 right-1/4 w-[450px] h-[450px] bg-violet-600/12 rounded-full blur-[140px]" />
          <div className="absolute bottom-0 left-1/3 w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[140px]" />
        </div>

        {/* Sticky Top Navigation Bar */}
        <nav className="sticky top-0 z-40 bg-[#060913]/80 backdrop-blur-xl border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <div
              onClick={() => scrollToSection('home')}
              className="flex items-center gap-2.5 cursor-pointer"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center shadow-lg shadow-blue-500/25">
                <Sparkles className="w-5 h-5 text-white" />
              </div>
              <span className="font-bold text-base sm:text-lg tracking-tight text-white">
                NEET Notes <span className="text-cyan-400">Studio</span>
              </span>
            </div>

            {/* Desktop Links */}
            <div className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
              <button onClick={() => scrollToSection('home')} className="hover:text-white transition">Home</button>
              <button onClick={() => scrollToSection('features')} className="hover:text-white transition">Features</button>
              <button onClick={() => scrollToSection('how-it-works')} className="hover:text-white transition">How It Works</button>
              <button onClick={() => scrollToSection('about')} className="hover:text-white transition">About</button>
              <button onClick={() => scrollToSection('contact')} className="hover:text-white transition">Contact</button>
            </div>

            {/* Right Auth + Mobile Toggle */}
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => { setAuthMode('login'); setAuthNotice(''); setAuthModalOpen(true); }}
                className="hidden sm:inline-flex items-center px-4 py-2 text-xs font-semibold rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-white transition"
              >
                Login / Sign Up
              </button>
              <button
                onClick={() => setView('simulator')}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white shadow-lg shadow-blue-600/25 transition"
              >
                Open Studio
              </button>
              <button
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="md:hidden p-2 rounded-lg text-slate-300 hover:bg-white/10"
                aria-label="Menu"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Mobile Hamburger Menu */}
          {mobileMenuOpen && (
            <div className="md:hidden bg-[#0a0f1e]/95 border-t border-white/10 px-4 py-4 space-y-3 text-sm">
              {[
                { id: 'home', label: 'Home' },
                { id: 'features', label: 'Features' },
                { id: 'how-it-works', label: 'How It Works' },
                { id: 'about', label: 'About' },
                { id: 'contact', label: 'Contact' },
              ].map((link) => (
                <button
                  key={link.id}
                  onClick={() => scrollToSection(link.id)}
                  className="block w-full text-left py-2 text-slate-300 hover:text-white"
                >
                  {link.label}
                </button>
              ))}
              <button
                onClick={() => { setMobileMenuOpen(false); setAuthMode('login'); setAuthNotice(''); setAuthModalOpen(true); }}
                className="w-full py-2.5 rounded-xl border border-white/15 bg-white/5 text-white font-semibold"
              >
                Login / Sign Up
              </button>
            </div>
          )}
        </nav>

        {/* HERO SECTION */}
        <section id="home" className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-14 sm:pt-24 pb-16 sm:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div className="space-y-6 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-500/10 border border-blue-400/25 text-blue-300 text-xs font-semibold">
                <Zap className="w-3.5 h-3.5 text-cyan-400" />
                AI-Powered Printable Notes Workspace for NEET
              </div>
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.1] text-white">
                Transform Your Study Slides Into{' '}
                <span className="bg-gradient-to-r from-blue-400 via-violet-400 to-cyan-300 bg-clip-text text-transparent">
                  Perfect Notes
                </span>
              </h1>
              <p className="text-slate-400 text-base sm:text-lg max-w-xl mx-auto lg:mx-0 leading-relaxed">
                An intelligent study workspace designed to help students organize lecture slides, customize layouts, and create clean, printable study notes effortlessly.
              </p>

              <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3.5 pt-2">
                <button
                  onClick={() => setView('simulator')}
                  className="w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white font-bold text-sm shadow-[0_0_30px_rgba(59,130,246,0.4)] hover:scale-[1.03] active:scale-[0.98] transition flex items-center justify-center gap-2"
                >
                  Start Creating Notes
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => scrollToSection('features')}
                  className="w-full sm:w-auto px-7 py-3.5 rounded-2xl border border-white/15 bg-white/5 hover:bg-white/10 text-white font-semibold text-sm transition"
                >
                  Explore Features
                </button>
              </div>
            </div>

            {/* Animated Simulator Preview Mockup */}
            <div className="relative">
              <div className="absolute -inset-1 bg-gradient-to-r from-blue-500 via-violet-500 to-cyan-400 rounded-3xl blur-xl opacity-30 animate-pulse" />
              <div className="relative bg-[#0d1326] border border-white/15 rounded-3xl p-4 sm:p-5 shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-rose-500/80" />
                    <span className="w-3 h-3 rounded-full bg-amber-400/80" />
                    <span className="w-3 h-3 rounded-full bg-emerald-400/80" />
                  </div>
                  <span className="text-[11px] font-medium text-slate-400">Live A4 Sheet Preview • 4 slides/page</span>
                </div>
                <div className="bg-white rounded-xl p-3 grid grid-cols-2 gap-2.5 shadow-inner">
                  {[
                    { tag: 'BIO #1', title: 'Mitochondria & ATP', bg: 'from-slate-50 to-blue-50' },
                    { tag: 'CHEM #2', title: 'SN1 vs SN2 Reaction', bg: 'from-slate-50 to-violet-50' },
                    { tag: 'PHY #3', title: "Gauss's Law & Flux", bg: 'from-slate-50 to-cyan-50' },
                    { tag: 'BIO #4', title: 'Cardiac Cycle ECG', bg: 'from-slate-50 to-emerald-50' },
                  ].map((item) => (
                    <div key={item.tag} className={`rounded-lg border border-slate-200 p-3 bg-gradient-to-br ${item.bg}`}>
                      <span className="inline-block text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white mb-1.5">
                        {item.tag}
                      </span>
                      <div className="text-xs font-bold text-slate-800">{item.title}</div>
                      <div className="h-1.5 w-4/5 bg-slate-300/70 rounded mt-2" />
                      <div className="h-1.5 w-2/3 bg-slate-200 rounded mt-1" />
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex items-center justify-between text-[11px] text-slate-400">
                  <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Dark→White Active
                  </span>
                  <span>75% Paper Saved</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 3: MAIN PROMINENT START CTA */}
        <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12 text-center">
          <div className="relative rounded-3xl border border-white/10 bg-gradient-to-br from-blue-950/60 via-[#0d1326] to-violet-950/60 p-8 sm:p-12 overflow-hidden">
            <div className="relative z-10 space-y-5">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white">
                Ready to Optimize Your Lecture PDFs?
              </h2>
              <p className="text-slate-400 text-sm sm:text-base max-w-lg mx-auto">
                Jump directly into the full studio workspace. Upload your slides, clean dark backgrounds, and export printable A4 notes in seconds.
              </p>
              <button
                onClick={() => setView('simulator')}
                className="inline-flex items-center gap-3 px-9 py-4 rounded-2xl bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 text-white font-extrabold text-sm sm:text-base tracking-wide shadow-[0_0_40px_rgba(34,211,238,0.4)] hover:shadow-[0_0_55px_rgba(99,102,241,0.6)] hover:scale-105 active:scale-95 transition-all"
              >
                <span>START USING SIMULATOR</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
          </div>
        </section>

        {/* SECTION 4: FEATURES DASHBOARD */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white">
              Everything You Need for Smarter Notes
            </h2>
            <p className="text-slate-400 mt-3 text-sm sm:text-base">
              Built directly around real student workflows—every feature listed below is active inside the studio.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {features.map((f) => (
              <div
                key={f.title}
                className="group p-6 rounded-2xl bg-white/[0.03] border border-white/10 hover:border-blue-400/50 hover:bg-white/[0.06] hover:-translate-y-1 transition-all"
              >
                <div className="w-11 h-11 rounded-xl bg-blue-500/15 border border-blue-400/25 flex items-center justify-center text-cyan-400 mb-4 group-hover:scale-110 transition">
                  <f.icon className="w-5 h-5" />
                </div>
                <h3 className="text-base font-bold text-white mb-2">{f.title}</h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 5: HOW IT WORKS */}
        <section id="how-it-works" className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
          <div className="text-center max-w-xl mx-auto mb-12">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white">How It Works</h2>
            <p className="text-slate-400 mt-2 text-sm sm:text-base">Three simple steps from heavy lecture slides to compact printable sheets.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { step: '01', title: 'Upload Your Study Slides', desc: 'Drag and drop PDF lecture decks, JPG, or PNG notes. Everything processes safely inside your browser.' },
              { step: '02', title: 'Customize Your Notes Layout', desc: 'Pick only the slides you need, convert dark backgrounds to white, and set your custom N-up row/column grid.' },
              { step: '03', title: 'Export and Study', desc: 'Download your crisp, print-ready A4 PDF in seconds and start revising smarter with less paper.' },
            ].map((item) => (
              <div key={item.step} className="relative p-7 rounded-2xl bg-white/[0.03] border border-white/10 text-center">
                <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 text-white font-extrabold flex items-center justify-center shadow-lg shadow-blue-500/30">
                  {item.step}
                </div>
                <h3 className="text-lg font-bold text-white mb-2">{item.title}</h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 8: ABOUT */}
        <section id="about" className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
          <div className="rounded-3xl bg-white/[0.03] border border-white/10 p-8 sm:p-12">
            <div className="max-w-2xl mb-10">
              <h2 className="text-3xl font-extrabold text-white mb-3">Built to Make Learning Simpler</h2>
              <p className="text-slate-400 text-sm sm:text-base leading-relaxed">
                Our mission is to make studying more organized, efficient, and accessible. We provide smart digital tools that help students transform their study materials into clean and structured notes.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-sm">
              {[
                { title: 'Our Mission', text: 'Reduce printing costs and help students revise faster with clean, high-yield study sheets.' },
                { title: 'Why We Built This', text: 'Dark-background online lecture PDFs waste printer ink and are difficult to annotate on paper.' },
                { title: 'Who Can Use It', text: 'NEET, JEE, board exam aspirants, medical students, and anyone studying from digital slides.' },
                { title: 'Our Vision', text: 'A fast, privacy-first, modern study toolkit accessible on every phone, tablet, and laptop.' },
              ].map((b) => (
                <div key={b.title} className="p-4 rounded-xl bg-white/[0.02] border border-white/5">
                  <h4 className="font-bold text-cyan-300 mb-1.5">{b.title}</h4>
                  <p className="text-xs text-slate-400 leading-relaxed">{b.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 7: SOCIAL MEDIA FOLLOW */}
        <section id="contact" className="max-w-4xl mx-auto px-4 sm:px-6 py-14 text-center">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white mb-3">Stay Connected With Us</h2>
          <p className="text-slate-400 text-sm mb-7">Follow for NEET study tips, updates, and new productivity tools.</p>
          <div className="flex flex-wrap items-center justify-center gap-3.5">
            {[
              { name: 'YouTube', href: 'https://youtube.com', style: 'hover:border-red-500/60 hover:text-red-400' },
              { name: 'Instagram', href: 'https://instagram.com', style: 'hover:border-pink-500/60 hover:text-pink-400' },
              { name: 'Telegram', href: 'https://t.me', style: 'hover:border-sky-500/60 hover:text-sky-400' },
              { name: 'X / Twitter', href: 'https://x.com', style: 'hover:border-slate-300/60 hover:text-white' },
            ].map((s) => (
              <a
                key={s.name}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white/5 border border-white/10 text-slate-200 text-sm font-semibold transition ${s.style}`}
              >
                {s.name}
                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
              </a>
            ))}
          </div>
        </section>

        {/* SECTION 9: FOOTER */}
        <footer className="mt-12 relative border-t border-white/10 bg-[#04070f]">
          <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-blue-500 to-transparent opacity-70" />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col md:flex-row items-center justify-between gap-6 text-xs text-slate-400">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div>
                <div className="font-bold text-white text-sm">NEET Notes Studio</div>
                <div className="text-[11px] text-slate-500">AI Smart Notes Optimizer</div>
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-5">
              <button onClick={() => scrollToSection('about')} className="hover:text-white transition">About</button>
              <button onClick={() => scrollToSection('contact')} className="hover:text-white transition">Contact</button>
              <a href="#privacy" onClick={(e) => e.preventDefault()} className="hover:text-white transition">Privacy Policy</a>
              <a href="#terms" onClick={(e) => e.preventDefault()} className="hover:text-white transition">Terms &amp; Conditions</a>
            </div>
            <div>© 2026 NEET Notes Studio. All Rights Reserved.</div>
          </div>
        </footer>

        {/* SECTION 6: LOGIN / SIGN UP MODAL (Frontend UI Ready) */}
        {authModalOpen && (
          <div
            onClick={() => setAuthModalOpen(false)}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-[#0d1326] border border-white/15 p-6 shadow-2xl text-white"
            >
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-lg font-bold">
                  {authMode === 'login' ? 'Welcome Back' : 'Create Account'}
                </h3>
                <button
                  onClick={() => setAuthModalOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleAuthSubmit} className="space-y-4">
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Email Address</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white/5 border border-white/10 rounded-xl outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-9 py-2.5 text-sm bg-white/5 border border-white/10 rounded-xl outline-none focus:border-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                {authMode === 'signup' && (
                  <div>
                    <label className="text-xs text-slate-400 block mb-1">Confirm Password</label>
                    <input
                      type="password"
                      required
                      value={authConfirmPassword}
                      onChange={(e) => setAuthConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full px-3 py-2.5 text-sm bg-white/5 border border-white/10 rounded-xl outline-none focus:border-blue-500"
                    />
                  </div>
                )}
                {authNotice && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-amber-200 text-xs">
                    {authNotice}
                  </div>
                )}
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white font-semibold text-sm transition"
                >
                  {authMode === 'login' ? 'Sign In' : 'Create Account'}
                </button>
              </form>
              <div className="mt-4 text-center text-xs text-slate-400">
                {authMode === 'login' ? (
                  <>
                    Don&apos;t have an account?{' '}
                    <button onClick={() => { setAuthMode('signup'); setAuthNotice(''); }} className="text-cyan-400 font-semibold hover:underline">
                      Sign Up
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button onClick={() => { setAuthMode('login'); setAuthNotice(''); }} className="text-cyan-400 font-semibold hover:underline">
                      Login
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: YOUR EXISTING FULLY FUNCTIONAL SIMULATOR (100% PRESERVED)
  // =========================================================================
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 font-sans">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={() => setView('landing')}
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition shrink-0"
            title="Back to Home"
          >
            <Home className="w-4 h-4" />
          </button>
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate leading-tight">
              NEET Notes Studio
            </h1>
            <p className="text-[11px] text-slate-500 truncate">
              AI Smart Notes Optimizer &amp; PDF Sheet Maker
            </p>
          </div>
        </div>

        {/* Center Undo/Redo & Quick Upload */}
        <div className="hidden md:flex items-center gap-1.5">
          <button
            onClick={handleUndo}
            disabled={historyIndex <= 0}
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35 transition"
            title="Undo"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            onClick={handleRedo}
            disabled={historyIndex >= history.length - 1}
            className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-35 transition"
            title="Redo"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <div className="h-5 w-px bg-slate-200 mx-1" />
          <input
            type="text"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            className="text-xs font-medium bg-slate-100 border border-transparent focus:border-indigo-400 focus:bg-white rounded-lg px-3 py-1.5 outline-none w-52 transition"
            placeholder="Project Name"
          />
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 transition"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Add PDF/Images</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="application/pdf,image/png,image/jpeg,image/jpg,.ppt,.pptx"
            className="hidden"
            onChange={(e) => {
              handleFileUpload(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            onClick={handleExportPDF}
            disabled={isProcessing || selectedSlides.length === 0}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 text-white shadow-sm transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF ({selectedSlides.length})</span>
          </button>
        </div>
      </header>

      {/* Mobile Tab Switcher */}
      <div className="lg:hidden flex bg-white border-b border-slate-200">
        {[
          { id: 'slides', label: `Slides (${selectedSlides.length}/${slides.length})`, icon: Layers },
          { id: 'preview', label: 'A4 Preview', icon: Eye },
          { id: 'settings', label: 'Controls', icon: Sliders },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setMobileView(tab.id)}
            className={`flex-1 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition ${
              mobileView === tab.id
                ? 'border-indigo-600 text-indigo-600 bg-indigo-50/40'
                : 'border-transparent text-slate-500'
            }`}
          >
            <tab.icon className="w-3.5 h-3.5" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Split-Screen Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* LEFT PANEL: Slide Library & Selection Workspace */}
        <aside
          className={`w-full lg:w-80 xl:w-96 bg-white border-r border-slate-200 flex flex-col ${
            mobileView !== 'slides' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Dropzone Header */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFileUpload(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="m-3 p-3 border-2 border-dashed border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 rounded-xl cursor-pointer transition text-center"
          >
            <div className="flex items-center justify-center gap-2 text-indigo-600 mb-0.5">
              <FilePlus className="w-4 h-4" />
              <span className="text-xs font-semibold">Drop PDF, JPG, PNG files here</span>
            </div>
            <p className="text-[11px] text-slate-400">100% browser-side • Private &amp; fast</p>
          </div>

          {/* Search & File Filter */}
          <div className="px-3 pb-2 space-y-2 border-b border-slate-100">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search slide text or number..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-100 rounded-lg border border-transparent focus:border-indigo-400 focus:bg-white outline-none"
              />
            </div>

            {files.length > 1 && (
              <select
                value={activeFileFilter}
                onChange={(e) => setActiveFileFilter(e.target.value)}
                className="w-full text-xs bg-slate-100 rounded-lg px-2.5 py-1.5 outline-none border border-transparent focus:border-indigo-400"
              >
                <option value="all">All Files ({slides.length} slides)</option>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.pageCount} pgs)
                  </option>
                ))}
              </select>
            )}

            {/* Quick Selection Toolbar */}
            <div className="flex flex-wrap gap-1">
              <button onClick={selectAll} className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 rounded-md transition">All</button>
              <button onClick={deselectAll} className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 rounded-md transition">None</button>
              <button onClick={selectOdd} className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 rounded-md transition">Odd</button>
              <button onClick={selectEven} className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 rounded-md transition">Even</button>
              <button onClick={invertSelection} className="px-2 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 rounded-md transition">Invert</button>
            </div>

            {/* Range Selector */}
            <div className="flex gap-1.5">
              <input
                type="text"
                value={rangeInput}
                onChange={(e) => setRangeInput(e.target.value)}
                placeholder="Range e.g. 1-4, 6"
                className="flex-1 text-[11px] bg-slate-100 rounded-md px-2.5 py-1 outline-none focus:bg-white focus:ring-1 focus:ring-indigo-400"
              />
              <button
                onClick={applyPageRange}
                className="px-2.5 py-1 text-[11px] font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-md transition"
              >
                Apply
              </button>
            </div>
          </div>

          {/* Slide Thumbnails List */}
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 max-h-[65vh] lg:max-h-[calc(100vh-290px)]">
            {visibleSlides.length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-xs">
                No slides match your filter.
              </div>
            ) : (
              visibleSlides.map((slide) => (
                <div
                  key={slide.id}
                  draggable
                  onDragStart={() => setDraggedIndex(slide.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropSlide(slide.id)}
                  className={`group relative flex items-center gap-2.5 p-2 rounded-xl border transition cursor-pointer ${
                    slide.selected
                      ? 'border-indigo-500 bg-indigo-50/40 shadow-sm'
                      : 'border-slate-200 bg-white opacity-70 hover:opacity-100'
                  }`}
                >
                  <div className="text-slate-300 group-hover:text-slate-500 cursor-grab shrink-0">
                    <GripVertical className="w-4 h-4" />
                  </div>

                  {/* Thumbnail */}
                  <div
                    onClick={() => toggleSlide(slide.id)}
                    className="relative w-20 h-12 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 shrink-0"
                  >
                    <img
                      src={slide.processedDataUrl}
                      alt={`Slide ${slide.originalIndex}`}
                      className="w-full h-full object-contain"
                    />
                    <span className="absolute top-0.5 left-0.5 bg-slate-900/80 text-white text-[9px] font-bold px-1 rounded">
                      #{slide.originalIndex}
                    </span>
                    {slide.isDark && bgSettings.bgMode === 'original' && (
                      <span className="absolute bottom-0.5 right-0.5 bg-amber-500 text-white text-[8px] font-bold px-1 rounded">
                        DARK
                      </span>
                    )}
                  </div>

                  {/* Info */}
                  <div onClick={() => toggleSlide(slide.id)} className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      {slide.selected ? (
                        <CheckSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-slate-800 truncate">
                        Slide {slide.originalIndex}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 truncate mt-0.5">
                      {slide.fileName}
                    </p>
                  </div>

                  {/* Quick Preview & Delete */}
                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setModalSlide(slide);
                        setShowBeforeAfter(true);
                      }}
                      className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded"
                      title="Zoom & Compare"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteSlide(slide.id);
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                      title="Remove slide"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* CENTER PANEL: Live A4 Sheet Preview */}
        <main
          className={`flex-1 bg-slate-200/70 flex flex-col overflow-hidden ${
            mobileView !== 'preview' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Preview Toolbar */}
          <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700">
                Sheet {previewPage + 1} of {totalPages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPreviewPage((p) => Math.max(0, p - 1))}
                  disabled={previewPage === 0}
                  className="p-1 rounded hover:bg-slate-100 disabled:opacity-35"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setPreviewPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={previewPage >= totalPages - 1}
                  className="p-1 rounded hover:bg-slate-100 disabled:opacity-35"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-medium text-[11px]">
                {slidesPerPage} slides/page • {layout.paperSize.toUpperCase()} {layout.orientation}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setPreviewZoom((z) => Math.max(0.45, +(z - 0.1).toFixed(2)))}
                className="p-1.5 rounded hover:bg-slate-100"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="w-11 text-center font-medium text-[11px]">
                {Math.round(previewZoom * 100)}%
              </span>
              <button
                onClick={() => setPreviewZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))}
                className="p-1.5 rounded hover:bg-slate-100"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Live Sheet Canvas Area */}
          <div className="flex-1 overflow-auto p-4 sm:p-8 flex items-start justify-center">
            <div
              className="bg-white shadow-xl border border-slate-300 relative transition-all duration-200 flex flex-col"
              style={{
                width: `${currentDims.w * 2.4 * previewZoom}px`,
                minHeight: `${currentDims.h * 2.4 * previewZoom}px`,
                padding: `${layout.margin * 2.4 * previewZoom}px`,
              }}
            >
              {/* Header */}
              {layout.showHeader && (
                <div
                  className="text-slate-500 border-b border-slate-200 pb-1 mb-2 truncate"
                  style={{ fontSize: `${Math.max(8, 10 * previewZoom)}px` }}
                >
                  {layout.headerText || projectName}
                </div>
              )}

              {/* N-Up Grid */}
              {selectedSlides.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-center py-20">
                  <Layers className="w-10 h-10 mb-2 opacity-40" />
                  <p className="text-sm font-medium">No slides selected</p>
                  <p className="text-xs">Select slides from the left panel to preview your A4 sheet.</p>
                </div>
              ) : (
                <div
                  className="flex-1 grid"
                  style={{
                    gridTemplateColumns: `repeat(${layout.cols}, 1fr)`,
                    gridTemplateRows: `repeat(${layout.rows}, 1fr)`,
                    columnGap: `${layout.gapX * 2.4 * previewZoom}px`,
                    rowGap: `${layout.gapY * 2.4 * previewZoom}px`,
                  }}
                >
                  {pageSlides.map((slide) => (
                    <div
                      key={slide.id}
                      onClick={() => {
                        setModalSlide(slide);
                        setShowBeforeAfter(true);
                      }}
                      className="relative flex items-center justify-center overflow-hidden bg-white cursor-pointer hover:ring-2 hover:ring-indigo-400 transition"
                      style={{
                        border: layout.showBorder ? '1px solid #cbd5e1' : 'none',
                      }}
                    >
                      <img
                        src={slide.processedDataUrl}
                        alt={`Slide ${slide.originalIndex}`}
                        className="w-full h-full object-contain"
                      />
                      {layout.showSlideNumber && (
                        <span className="absolute top-1 left-1 bg-slate-900/80 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                          #{slide.originalIndex}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Footer */}
              {layout.showPageNumber && (
                <div
                  className="text-center text-slate-400 pt-2 mt-2 border-t border-slate-100"
                  style={{ fontSize: `${Math.max(8, 9.5 * previewZoom)}px` }}
                >
                  Page {previewPage + 1} of {totalPages} • NEET Notes Studio
                </div>
              )}
            </div>
          </div>
        </main>

        {/* RIGHT PANEL: Layout, Dark-to-White & AI Optimizer Settings */}
        <aside
          className={`w-full lg:w-80 bg-white border-l border-slate-200 flex flex-col ${
            mobileView !== 'settings' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Settings Tabs */}
          <div className="flex border-b border-slate-200 text-xs font-semibold">
            {[
              { id: 'layout', label: 'Layout', icon: Grid },
              { id: 'background', label: 'Dark→White', icon: Sun },
              { id: 'ai', label: 'AI Tools', icon: Wand2 },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className={`flex-1 py-3 flex items-center justify-center gap-1 border-b-2 transition ${
                  activeTab === t.id
                    ? 'border-indigo-600 text-indigo-600 bg-indigo-50/30'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <t.icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-5 max-h-[70vh] lg:max-h-[calc(100vh-140px)]">
            {/* LAYOUT TAB */}
            {activeTab === 'layout' && (
              <>
                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-2">
                    Slides Per Page (N-Up)
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {LAYOUT_PRESETS.map((p) => {
                      const active = layout.cols === p.cols && layout.rows === p.rows;
                      return (
                        <button
                          key={p.label}
                          onClick={() => setLayout((l) => ({ ...l, cols: p.cols, rows: p.rows }))}
                          className={`py-2 px-1 rounded-lg text-[11px] font-semibold border transition ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Columns</label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={layout.cols}
                      onChange={(e) => setLayout((l) => ({ ...l, cols: Math.max(1, Math.min(6, +e.target.value)) }))}
                      className="w-full px-2.5 py-1.5 text-xs bg-slate-100 rounded-lg outline-none focus:ring-1 focus:ring-indigo-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Rows</label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={layout.rows}
                      onChange={(e) => setLayout((l) => ({ ...l, rows: Math.max(1, Math.min(6, +e.target.value)) }))}
                      className="w-full px-2.5 py-1.5 text-xs bg-slate-100 rounded-lg outline-none focus:ring-1 focus:ring-indigo-400"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Paper Size</label>
                    <select
                      value={layout.paperSize}
                      onChange={(e) => setLayout((l) => ({ ...l, paperSize: e.target.value }))}
                      className="w-full px-2 py-1.5 text-xs bg-slate-100 rounded-lg outline-none"
                    >
                      <option value="a4">A4 (210×297mm)</option>
                      <option value="a3">A3 (297×420mm)</option>
                      <option value="letter">Letter</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-slate-600 block mb-1">Orientation</label>
                    <select
                      value={layout.orientation}
                      onChange={(e) => setLayout((l) => ({ ...l, orientation: e.target.value }))}
                      className="w-full px-2 py-1.5 text-xs bg-slate-100 rounded-lg outline-none"
                    >
                      <option value="portrait">Portrait</option>
                      <option value="landscape">Landscape</option>
                    </select>
                  </div>
                </div>

                {/* Spacing Sliders */}
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="font-semibold text-slate-600">Page Margin</span>
                      <span className="text-slate-500">{layout.margin} mm</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={20}
                      value={layout.margin}
                      onChange={(e) => setLayout((l) => ({ ...l, margin: +e.target.value }))}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="font-semibold text-slate-600">Horizontal Gap</span>
                      <span className="text-slate-500">{layout.gapX} mm</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={15}
                      value={layout.gapX}
                      onChange={(e) => setLayout((l) => ({ ...l, gapX: +e.target.value }))}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="font-semibold text-slate-600">Vertical Gap</span>
                      <span className="text-slate-500">{layout.gapY} mm</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={15}
                      value={layout.gapY}
                      onChange={(e) => setLayout((l) => ({ ...l, gapY: +e.target.value }))}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                </div>

                {/* Toggles */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  {[
                    { key: 'showBorder', label: 'Slide Borders' },
                    { key: 'showSlideNumber', label: 'Original Slide Numbers (#)' },
                    { key: 'showPageNumber', label: 'Sheet Page Numbers' },
                    { key: 'showHeader', label: 'Document Header' },
                  ].map((item) => (
                    <label key={item.key} className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={layout[item.key]}
                        onChange={(e) => setLayout((l) => ({ ...l, [item.key]: e.target.checked }))}
                        className="w-4 h-4 accent-indigo-600 rounded"
                      />
                    </label>
                  ))}
                </div>
              </>
            )}

            {/* BACKGROUND / DARK-TO-WHITE TAB */}
            {activeTab === 'background' && (
              <>
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                  <div className="font-bold flex items-center gap-1.5 mb-1">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    Intelligent Dark-to-White
                  </div>
                  <p className="text-[11px] leading-relaxed">
                    Detects dark backgrounds and converts them to print-ready white while preserving diagrams, arrows, and colors.
                  </p>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-2">Background Mode</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'original', label: 'Original' },
                      { id: 'darkToWhite', label: '⚡ Dark → White' },
                      { id: 'white', label: 'Pure White' },
                      { id: 'offwhite', label: 'Off-White' },
                      { id: 'lightgrey', label: 'Light Grey' },
                      { id: 'cream', label: 'Soft Cream' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        onClick={() => setBgSettings((b) => ({ ...b, bgMode: m.id }))}
                        className={`py-2 px-2 rounded-lg text-[11px] font-semibold border transition ${
                          bgSettings.bgMode === m.id
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-indigo-300'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-800 block mb-2">Print Color Mode</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'color', label: 'Color' },
                      { id: 'grayscale', label: 'Grayscale' },
                      { id: 'bw', label: 'B & W' },
                    ].map((c) => (
                      <button
                        key={c.id}
                        onClick={() => setBgSettings((b) => ({ ...b, colorMode: c.id }))}
                        className={`py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                          bgSettings.colorMode === c.id
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="font-semibold text-slate-600">Contrast Boost</span>
                      <span>{bgSettings.contrast.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.8}
                      max={1.6}
                      step={0.05}
                      value={bgSettings.contrast}
                      onChange={(e) => setBgSettings((b) => ({ ...b, contrast: +e.target.value }))}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="font-semibold text-slate-600">Brightness</span>
                      <span>{bgSettings.brightness.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.4}
                      step={0.05}
                      value={bgSettings.brightness}
                      onChange={(e) => setBgSettings((b) => ({ ...b, brightness: +e.target.value }))}
                      className="w-full accent-indigo-600"
                    />
                  </div>
                  <label className="flex items-center justify-between text-xs text-slate-700 cursor-pointer pt-1">
                    <span>Preserve Colored Diagrams</span>
                    <input
                      type="checkbox"
                      checked={bgSettings.preserveDiagrams}
                      onChange={(e) => setBgSettings((b) => ({ ...b, preserveDiagrams: e.target.checked }))}
                      className="w-4 h-4 accent-indigo-600"
                    />
                  </label>
                </div>
              </>
            )}

            {/* AI TOOLS TAB */}
            {activeTab === 'ai' && (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-100">
                  <div className="text-xs font-bold text-indigo-900 flex items-center gap-1.5 mb-1">
                    <ShieldCheck className="w-4 h-4 text-indigo-600" />
                    AI Content Safety
                  </div>
                  <p className="text-[11px] text-indigo-800 leading-relaxed">
                    100% of original formulas, diagrams, and educational text are preserved. No rewriting or silent dropping.
                  </p>
                </div>

                {/* Dark Slide Detection */}
                <div className="p-3 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">Dark Slide Detector</span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                      {darkSlideCount} found
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Automatically detected {darkSlideCount} dark-background slides that waste printer ink.
                  </p>
                  <button
                    onClick={() => {
                      setBgSettings((b) => ({ ...b, bgMode: 'darkToWhite', contrast: 1.15 }));
                      showToast('Applied AI Dark-to-White Cleaner!', 'success');
                    }}
                    className="w-full py-2 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition"
                  >
                    Auto-Clean Dark Slides
                  </button>
                </div>

                {/* Layout Recommendation */}
                <div className="p-3 rounded-xl border border-slate-200 space-y-2">
                  <div className="text-xs font-bold text-slate-800">AI Layout Recommendation</div>
                  <p className="text-[11px] text-slate-500">
                    {selectedSlides.length <= 4
                      ? 'Low slide count: 2 slides/page keeps formulas crisp and spacious.'
                      : 'Optimal for NEET revision: 4 slides/page (2×2) saves 75% paper while keeping small labels readable.'}
                  </p>
                  <button
                    onClick={() => {
                      const rec = selectedSlides.length <= 4 ? { cols: 1, rows: 2 } : { cols: 2, rows: 2 };
                      setLayout((l) => ({ ...l, ...rec }));
                      showToast(`Applied ${rec.cols * rec.rows} slides/page layout!`, 'success');
                    }}
                    className="w-full py-2 text-xs font-semibold rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 transition"
                  >
                    Apply Recommended Layout
                  </button>
                </div>

                {/* Readability Warning */}
                {slidesPerPage >= 9 && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] flex gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold block">Readability Notice</span>
                      {slidesPerPage} slides/page may shrink small NCERT diagrams. Consider 4 or 6 slides/page.
                    </div>
                  </div>
                )}

                {/* Export Summary */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Selected Slides:</span>
                    <span className="font-bold text-slate-800">{selectedSlides.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Output A4 Pages:</span>
                    <span className="font-bold text-slate-800">{totalPages}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Paper Saved:</span>
                    <span className="font-bold text-emerald-600">
                      {selectedSlides.length > 0
                        ? `${Math.max(0, Math.round((1 - totalPages / selectedSlides.length) * 100))}%`
                        : '0%'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Before / After Zoom Modal */}
      {modalSlide && (
        <div
          onClick={() => setModalSlide(null)}
          className="fixed inset-0 z-50 bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="font-bold text-sm text-slate-800">
                Slide #{modalSlide.originalIndex} — {modalSlide.fileName}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowBeforeAfter((v) => !v)}
                  className="px-3 py-1 text-xs font-semibold rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                >
                  {showBeforeAfter ? 'Single View' : 'Compare Before/After'}
                </button>
                <button
                  onClick={() => setModalSlide(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 bg-slate-100">
              {showBeforeAfter ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="bg-white p-2 rounded-xl border border-slate-200">
                    <div className="text-[11px] font-bold text-slate-500 mb-1.5 uppercase">Original</div>
                    <img src={modalSlide.originalDataUrl} alt="Original" className="w-full rounded-lg border border-slate-100" />
                  </div>
                  <div className="bg-white p-2 rounded-xl border border-indigo-200">
                    <div className="text-[11px] font-bold text-indigo-600 mb-1.5 uppercase">Optimized (Print Ready)</div>
                    <img src={modalSlide.processedDataUrl} alt="Processed" className="w-full rounded-lg border border-slate-100" />
                  </div>
                </div>
              ) : (
                <img
                  src={modalSlide.processedDataUrl}
                  alt="Preview"
                  className="w-full max-h-[70vh] object-contain rounded-xl bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Processing Overlay */}
      {isProcessing && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl p-5 max-w-xs w-full text-center space-y-3">
            <RefreshCw className="w-7 h-7 text-indigo-600 animate-spin mx-auto" />
            <div className="text-sm font-bold text-slate-800">{processMessage || 'Processing...'}</div>
            {exportProgress > 0 && (
              <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                <div
                  className="bg-indigo-600 h-full transition-all duration-200"
                  style={{ width: `${exportProgress}%` }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold bg-slate-900 text-white">
          {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
          {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400" />}
          {toast.type === 'info' && <Info className="w-4 h-4 text-indigo-400" />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
