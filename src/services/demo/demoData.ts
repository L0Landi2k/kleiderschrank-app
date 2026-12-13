// GENERIERT: Demo-Kleiderschrank. Fotos aus dem CC0-Datensatz „clothing-dataset-small“
// (github.com/alexeygrigorev/clothing-dataset-small), verarbeitet mit der echten App-Pipeline
// (Freistellen + Claude-Analyse). Damen-/Unisex-Teile (außer d29) seit 12/2026 als Shop-Foto (Gemini, Prompt aus
// src/services/studio/prompt.ts, Stufe „fast“), Hintergrund entfernt; neu erzeugen: tools/screenshots/README.md.
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';

export type DemoItem = Pick<
  Garment,
  'aspect' | 'category' | 'subcategory' | 'name' | 'colors' | 'pattern' | 'fit' | 'material' | 'seasons' | 'occasions' | 'formality' | 'styleTags' | 'price' | 'bagSize'
> & { key: string };

export const DEMO_IMAGES: Record<string, number> = {
  d01: require('../../../assets/demo/d01.png'),
  d02: require('../../../assets/demo/d02.png'),
  d03: require('../../../assets/demo/d03.png'),
  d04: require('../../../assets/demo/d04.png'),
  d05: require('../../../assets/demo/d05.png'),
  d06: require('../../../assets/demo/d06.png'),
  d07: require('../../../assets/demo/d07.png'),
  d08: require('../../../assets/demo/d08.png'),
  d09: require('../../../assets/demo/d09.png'),
  d10: require('../../../assets/demo/d10.png'),
  d11: require('../../../assets/demo/d11.png'),
  d12: require('../../../assets/demo/d12.png'),
  d13: require('../../../assets/demo/d13.png'),
  d14: require('../../../assets/demo/d14.png'),
  d15: require('../../../assets/demo/d15.png'),
  d16: require('../../../assets/demo/d16.png'),
  d17: require('../../../assets/demo/d17.png'),
  d18: require('../../../assets/demo/d18.png'),
  d19: require('../../../assets/demo/d19.png'),
  d20: require('../../../assets/demo/d20.png'),
  d21: require('../../../assets/demo/d21.png'),
  d22: require('../../../assets/demo/d22.png'),
  d23: require('../../../assets/demo/d23.png'),
  d24: require('../../../assets/demo/d24.png'),
  d25: require('../../../assets/demo/d25.png'),
  d26: require('../../../assets/demo/d26.png'),
  d27: require('../../../assets/demo/d27.png'),
  d28: require('../../../assets/demo/d28.png'),
  d29: require('../../../assets/demo/d29.png'),
  d30: require('../../../assets/demo/d30.png'),
  d31: require('../../../assets/demo/d31.png'),
  d32: require('../../../assets/demo/d32.png'),
  d33: require('../../../assets/demo/d33.png'),
  d34: require('../../../assets/demo/d34.png'),
};

export const DEMO_ITEMS: DemoItem[] = [
  {
    "key": "d01",
    "aspect": 0.659,
    "category": "tops",
    "subcategory": t('Schößchentop'),
    "name": t('Rosa ärmelloses Schößchentop'),
    "colors": [
      {
        "name": "rose",
        "hex": "#D9958A",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "slim",
    "material": t('Polyester'),
    "seasons": [
      "spring",
      "summer"
    ],
    "occasions": [
      "business_casual",
      "business",
      "date",
      "evening",
      "festive"
    ],
    "formality": 3,
    "styleTags": [
      "feminin",
      "elegant",
      "klassisch",
      "minimalistisch"
    ],
    "price": 19.99
  },
  {
    "key": "d02",
    "aspect": 0.583,
    "category": "dresses",
    "subcategory": t('Etuikleid'),
    "name": t('Magenta Etuikleid mit Halbarm'),
    "colors": [
      {
        "name": "purple",
        "hex": "#9B1F6E",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "slim",
    "material": t('Wollmischung'),
    "seasons": [
      "spring",
      "autumn",
      "winter"
    ],
    "occasions": [
      "business",
      "business_casual",
      "evening",
      "date",
      "festive"
    ],
    "formality": 4,
    "styleTags": [
      "klassisch",
      "elegant",
      "feminin",
      "businesslook"
    ],
    "price": 69.95
  },
  {
    "key": "d03",
    "aspect": 0.594,
    "category": "dresses",
    "subcategory": t('Minikleid'),
    "name": t('Rot-weiß kariertes Vichy-Kleid mit Cut-outs'),
    "colors": [
      {
        "name": "red",
        "hex": "#B5485E",
        "share": 0.55
      },
      {
        "name": "white",
        "hex": "#F2EEF0",
        "share": 0.45
      }
    ],
    "pattern": "checked",
    "fit": "regular",
    "material": t('Baumwolle'),
    "seasons": [
      "spring",
      "summer"
    ],
    "occasions": [
      "casual",
      "date"
    ],
    "formality": 2,
    "styleTags": [
      "feminin",
      "romantisch",
      "retro",
      "sommerlich"
    ]
  },
  {
    "key": "d04",
    "aspect": 0.484,
    "category": "dresses",
    "subcategory": t('Hemdblusenkleid'),
    "name": t('Blaues ärmelloses Hemdblusenkleid mit Spitzeneinsatz'),
    "colors": [
      {
        "name": "navy",
        "hex": "#2B3F6B",
        "share": 0.82
      },
      {
        "name": "cream",
        "hex": "#EDE8DC",
        "share": 0.18
      }
    ],
    "pattern": "other",
    "fit": "loose",
    "material": t('Baumwolle'),
    "seasons": [
      "spring",
      "summer"
    ],
    "occasions": [
      "casual",
      "date"
    ],
    "formality": 2,
    "styleTags": [
      "boho",
      "romantisch",
      "lässig",
      "feminin"
    ],
    "price": 49.99
  },
  {
    "key": "d05",
    "aspect": 0.78,
    "category": "tops",
    "subcategory": t('Rollkragenpullover'),
    "name": t('Schwarzer Rollkragenpullover'),
    "colors": [
      {
        "name": "black",
        "hex": "#111111",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Wolle'),
    "seasons": [
      "autumn",
      "winter"
    ],
    "occasions": [
      "business_casual",
      "casual",
      "evening",
      "date",
      "business"
    ],
    "formality": 3,
    "styleTags": [
      "klassisch",
      "minimalistisch",
      "zeitlos"
    ],
    "price": 59.9
  },
  {
    "key": "d06",
    "aspect": 0.8,
    "category": "tops",
    "subcategory": t('Pullover'),
    "name": t('Dunkelgrauer Feinstrick-Pullover mit V-Ausschnitt'),
    "colors": [
      {
        "name": "grey",
        "hex": "#3E4350",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Baumwolle'),
    "seasons": [
      "spring",
      "autumn",
      "winter"
    ],
    "occasions": [
      "casual",
      "business_casual"
    ],
    "formality": 2,
    "styleTags": [
      "klassisch",
      "minimalistisch",
      "basic"
    ]
  },
  {
    "key": "d07",
    "aspect": 0.738,
    "category": "outerwear",
    "subcategory": t('Blazer'),
    "name": t('Navy Strickblazer'),
    "colors": [
      {
        "name": "navy",
        "hex": "#1C2233",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Strick (Baumwolle/Viskose)'),
    "seasons": [
      "spring",
      "autumn",
      "winter"
    ],
    "occasions": [
      "business_casual",
      "casual",
      "date",
      "evening"
    ],
    "formality": 3,
    "styleTags": [
      "klassisch",
      "minimalistisch",
      "smart casual"
    ],
    "price": 129
  },
  {
    "key": "d08",
    "aspect": 0.803,
    "category": "tops",
    "subcategory": t('Spitzenbluse'),
    "name": t('Cremefarbene Spitzenbluse mit Bubikragen'),
    "colors": [
      {
        "name": "cream",
        "hex": "#F3EDD3",
        "share": 0.92
      },
      {
        "name": "silver",
        "hex": "#C8C8C8",
        "share": 0.05
      },
      {
        "name": "white",
        "hex": "#F8F6EE",
        "share": 0.03
      }
    ],
    "pattern": "floral",
    "fit": "regular",
    "material": t('Spitze (Polyester)'),
    "seasons": [
      "spring",
      "autumn",
      "winter"
    ],
    "occasions": [
      "festive",
      "business_casual",
      "date",
      "evening"
    ],
    "formality": 3,
    "styleTags": [
      "romantisch",
      "verspielt",
      "feminin",
      "vintage"
    ],
    "price": 39.95
  },
  {
    "key": "d09",
    "aspect": 0.789,
    "category": "outerwear",
    "subcategory": t('Bomberjacke'),
    "name": t('Olivgrüne Bomberjacke'),
    "colors": [
      {
        "name": "olive",
        "hex": "#4A4A38",
        "share": 0.92
      },
      {
        "name": "silver",
        "hex": "#C0C0C0",
        "share": 0.03
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Polyester'),
    "seasons": [
      "spring",
      "autumn"
    ],
    "occasions": [
      "casual",
      "date"
    ],
    "formality": 2,
    "styleTags": [
      "lässig",
      "urban",
      "minimalistisch",
      "streetwear"
    ]
  },
  {
    "key": "d10",
    "aspect": 0.809,
    "category": "outerwear",
    "subcategory": t('Bouclé-Jacke'),
    "name": t('Cremefarbene Tweed-Jacke mit Kontrastbesatz'),
    "colors": [
      {
        "name": "cream",
        "hex": "#EAE3D2",
        "share": 0.7
      },
      {
        "name": "navy",
        "hex": "#2B3245",
        "share": 0.25
      },
      {
        "name": "gold",
        "hex": "#C9A85C",
        "share": 0.05
      }
    ],
    "pattern": "other",
    "fit": "regular",
    "material": t('Tweed (Bouclé, Baumwollmischung)'),
    "seasons": [
      "spring",
      "autumn"
    ],
    "occasions": [
      "business",
      "business_casual",
      "casual",
      "date",
      "evening",
      "festive"
    ],
    "formality": 4,
    "styleTags": [
      "klassisch",
      "elegant",
      "feminin",
      "chic"
    ],
    "price": 99.95
  },
  {
    "key": "d11",
    "aspect": 0.662,
    "category": "outerwear",
    "subcategory": t('Übergangsjacke'),
    "name": t('Olivgrüne Nylonjacke mit Taillengürtel'),
    "colors": [
      {
        "name": "olive",
        "hex": "#6E6B2E",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Nylon'),
    "seasons": [
      "spring",
      "autumn"
    ],
    "occasions": [
      "casual",
      "business_casual"
    ],
    "formality": 2,
    "styleTags": [
      "utility",
      "sportlich",
      "minimalistisch"
    ],
    "price": 129
  },
  {
    "key": "d12",
    "aspect": 0.391,
    "category": "bottoms",
    "subcategory": t('Cargohose'),
    "name": t('Beige Baumwollhose mit aufgesetzten Taschen'),
    "colors": [
      {
        "name": "beige",
        "hex": "#D9D0B8",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "slim",
    "material": t('Baumwolle'),
    "seasons": [
      "spring",
      "summer",
      "autumn"
    ],
    "occasions": [
      "casual",
      "business_casual"
    ],
    "formality": 2,
    "styleTags": [
      "lässig",
      "utility",
      "minimalistisch"
    ]
  },
  {
    "key": "d13",
    "aspect": 0.38,
    "category": "bottoms",
    "subcategory": t('Skinny Jeans'),
    "name": t('Blaue Skinny Jeans'),
    "colors": [
      {
        "name": "denim",
        "hex": "#3A5A9A",
        "share": 0.95
      },
      {
        "name": "gold",
        "hex": "#B08A4A",
        "share": 0.05
      }
    ],
    "pattern": "solid",
    "fit": "slim",
    "material": t('Denim (Baumwolle mit Stretch)'),
    "seasons": [
      "spring",
      "summer",
      "autumn",
      "winter"
    ],
    "occasions": [
      "casual",
      "date",
      "evening"
    ],
    "formality": 2,
    "styleTags": [
      "lässig",
      "klassisch",
      "basic"
    ],
    "price": 39.99
  },
  {
    "key": "d14",
    "aspect": 0.405,
    "category": "bottoms",
    "subcategory": t('Stoffhose'),
    "name": t('Graue Melange-Stoffhose'),
    "colors": [
      {
        "name": "grey",
        "hex": "#4A4A4A",
        "share": 0.85
      },
      {
        "name": "silver",
        "hex": "#A8A8A8",
        "share": 0.15
      }
    ],
    "pattern": "other",
    "fit": "slim",
    "material": t('Jersey mit Stretch'),
    "seasons": [
      "autumn",
      "winter",
      "spring"
    ],
    "occasions": [
      "business_casual",
      "casual",
      "evening"
    ],
    "formality": 3,
    "styleTags": [
      "klassisch",
      "elegant",
      "schlicht"
    ],
    "price": 49.95
  },
  {
    "key": "d15",
    "aspect": 0.411,
    "category": "bottoms",
    "subcategory": t('Stoffhose'),
    "name": t('Rosé Stoffhose'),
    "colors": [
      {
        "name": "rose",
        "hex": "#D9BDBF",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "slim",
    "material": t('Polyester-Mischgewebe'),
    "seasons": [
      "spring",
      "summer",
      "autumn"
    ],
    "occasions": [
      "business_casual",
      "casual",
      "date"
    ],
    "formality": 3,
    "styleTags": [
      "klassisch",
      "feminin",
      "minimalistisch"
    ]
  },
  {
    "key": "d16",
    "aspect": 0.988,
    "category": "tops",
    "subcategory": t('Hemd'),
    "name": t('Hellgrau gestreiftes Businesshemd'),
    "colors": [
      {
        "name": "grey",
        "hex": "#C9C4CC",
        "share": 0.6
      },
      {
        "name": "white",
        "hex": "#EDEBEF",
        "share": 0.4
      }
    ],
    "pattern": "striped",
    "fit": "slim",
    "material": t('Baumwolle'),
    "seasons": [
      "spring",
      "summer",
      "autumn",
      "winter"
    ],
    "occasions": [
      "business",
      "business_casual",
      "date",
      "festive"
    ],
    "formality": 4,
    "styleTags": [
      "klassisch",
      "elegant",
      "business"
    ],
    "price": 19.99
  },
  {
    "key": "d17",
    "aspect": 1.084,
    "category": "tops",
    "subcategory": t('Hemd'),
    "name": t('Hellblaues Businesshemd'),
    "colors": [
      {
        "name": "lightblue",
        "hex": "#9FB4CC",
        "share": 0.95
      },
      {
        "name": "brown",
        "hex": "#5A4A3C",
        "share": 0.05
      }
    ],
    "pattern": "solid",
    "fit": "slim",
    "material": t('Baumwolle'),
    "seasons": [
      "spring",
      "summer",
      "autumn",
      "winter"
    ],
    "occasions": [
      "business",
      "business_casual",
      "casual",
      "date",
      "evening",
      "festive"
    ],
    "formality": 4,
    "styleTags": [
      "klassisch",
      "elegant",
      "minimalistisch",
      "business"
    ],
    "price": 29.99
  },
  {
    "key": "d18",
    "aspect": 0.686,
    "category": "shoes",
    "subcategory": t('Keilabsatzstiefel'),
    "name": t('Schwarze Leder-Keilstiefel'),
    "colors": [
      {
        "name": "black",
        "hex": "#141414",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Leder'),
    "seasons": [
      "autumn",
      "winter"
    ],
    "occasions": [
      "casual",
      "evening",
      "date"
    ],
    "formality": 3,
    "styleTags": [
      "klassisch",
      "feminin",
      "elegant"
    ]
  },
  {
    "key": "d19",
    "aspect": 0.978,
    "category": "shoes",
    "subcategory": t('Loafer'),
    "name": t('Camel Nubuk-Pennyloafer'),
    "colors": [
      {
        "name": "camel",
        "hex": "#B07A45",
        "share": 0.75
      },
      {
        "name": "brown",
        "hex": "#5A4636",
        "share": 0.15
      },
      {
        "name": "white",
        "hex": "#F2F2F0",
        "share": 0.1
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Nubukleder'),
    "seasons": [
      "spring",
      "summer",
      "autumn"
    ],
    "occasions": [
      "casual",
      "business_casual",
      "date"
    ],
    "formality": 2,
    "styleTags": [
      "lässig",
      "sommerlich",
      "klassisch",
      "preppy"
    ],
    "price": 99.9
  },
  {
    "key": "d20",
    "aspect": 1.604,
    "category": "shoes",
    "subcategory": t('Sneaker'),
    "name": t('Cremeweiße Low-Top-Canvas-Sneaker'),
    "colors": [
      {
        "name": "cream",
        "hex": "#EDE6D3",
        "share": 0.85
      },
      {
        "name": "white",
        "hex": "#F4F2EC",
        "share": 0.1
      },
      {
        "name": "burgundy",
        "hex": "#8A2A2E",
        "share": 0.05
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Canvas'),
    "seasons": [
      "spring",
      "summer",
      "autumn"
    ],
    "occasions": [
      "casual",
      "sporty"
    ],
    "formality": 1,
    "styleTags": [
      "lässig",
      "klassisch",
      "sportlich",
      "retro"
    ],
    "price": 119
  },
  {
    "key": "d21",
    "aspect": 1.325,
    "category": "shoes",
    "subcategory": t('Slipper'),
    "name": t('Hellgraue perforierte Slipper'),
    "colors": [
      {
        "name": "grey",
        "hex": "#C9C6BC",
        "share": 0.85
      },
      {
        "name": "beige",
        "hex": "#D8D2C4",
        "share": 0.15
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Leder'),
    "seasons": [
      "spring",
      "summer"
    ],
    "occasions": [
      "casual"
    ],
    "formality": 2,
    "styleTags": [
      "bequem",
      "sommerlich",
      "klassisch"
    ]
  },
  {
    "key": "d22",
    "aspect": 0.656,
    "category": "shoes",
    "subcategory": t('Schnürhalbschuh'),
    "name": t('Dunkelblaue Schnürschuhe'),
    "colors": [
      {
        "name": "navy",
        "hex": "#1F2633",
        "share": 0.8
      },
      {
        "name": "camel",
        "hex": "#B07A45",
        "share": 0.15
      },
      {
        "name": "red",
        "hex": "#A02828",
        "share": 0.05
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Kunstleder'),
    "seasons": [
      "spring",
      "autumn",
      "winter"
    ],
    "occasions": [
      "casual",
      "business_casual"
    ],
    "formality": 3,
    "styleTags": [
      "klassisch",
      "smart casual",
      "sportlich-elegant"
    ],
    "price": 79.99
  },
  {
    "key": "d23",
    "aspect": 0.944,
    "category": "bottoms",
    "subcategory": t('Skaterrock'),
    "name": t('Schwarzer Skaterrock'),
    "colors": [
      {
        "name": "black",
        "hex": "#1A1A1A",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "loose",
    "material": t('Polyester-Jersey'),
    "seasons": [
      "spring",
      "summer",
      "autumn"
    ],
    "occasions": [
      "casual",
      "date",
      "evening"
    ],
    "formality": 2,
    "styleTags": [
      "verspielt",
      "feminin",
      "basic"
    ],
    "price": 59.99
  },
  {
    "key": "d24",
    "aspect": 0.811,
    "category": "bottoms",
    "subcategory": t('Minirock'),
    "name": t('Roter Minirock'),
    "colors": [
      {
        "name": "red",
        "hex": "#C8321E",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "slim",
    "material": t('Polyester-Mischgewebe'),
    "seasons": [
      "spring",
      "summer",
      "autumn"
    ],
    "occasions": [
      "casual",
      "evening",
      "date",
      "business_casual"
    ],
    "formality": 2,
    "styleTags": [
      "minimalistisch",
      "feminin",
      "klassisch"
    ]
  },
  {
    "key": "d25",
    "aspect": 0.614,
    "category": "bottoms",
    "subcategory": t('Jeansrock'),
    "name": t('Dunkelblauer Jeans-Bleistiftrock'),
    "colors": [
      {
        "name": "denim",
        "hex": "#1F2838",
        "share": 0.9
      },
      {
        "name": "navy",
        "hex": "#2E3A52",
        "share": 0.1
      }
    ],
    "pattern": "solid",
    "fit": "slim",
    "material": t('Denim (Baumwolle mit Elasthan)'),
    "seasons": [
      "spring",
      "summer",
      "autumn",
      "winter"
    ],
    "occasions": [
      "casual",
      "business_casual",
      "date"
    ],
    "formality": 2,
    "styleTags": [
      "klassisch",
      "lässig",
      "feminin",
      "zeitlos"
    ],
    "price": 39.99
  },
  {
    "key": "d26",
    "aspect": 0.923,
    "category": "tops",
    "subcategory": t('Bluse'),
    "name": t('Gelbe Blusenshirt mit Raglanärmeln'),
    "colors": [
      {
        "name": "yellow",
        "hex": "#F2E43A",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Polyester'),
    "seasons": [
      "spring",
      "summer"
    ],
    "occasions": [
      "casual",
      "business_casual",
      "date"
    ],
    "formality": 3,
    "styleTags": [
      "minimalistisch",
      "feminin",
      "farbenfroh",
      "sommerlich"
    ],
    "price": 19.99
  },
  {
    "key": "d27",
    "aspect": 0.836,
    "category": "tops",
    "subcategory": t('T-Shirt'),
    "name": t('Weißes Basic-T-Shirt'),
    "colors": [
      {
        "name": "white",
        "hex": "#F2F0EA",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Baumwolle'),
    "seasons": [
      "spring",
      "summer",
      "autumn"
    ],
    "occasions": [
      "casual",
      "lounge",
      "sporty"
    ],
    "formality": 1,
    "styleTags": [
      "basic",
      "minimalistisch",
      "lässig",
      "zeitlos"
    ]
  },
  {
    "key": "d28",
    "aspect": 0.773,
    "category": "tops",
    "subcategory": t('T-Shirt'),
    "name": t('Schwarzes T-Shirt mit kleinem Logo'),
    "colors": [
      {
        "name": "black",
        "hex": "#0E0E10",
        "share": 0.98
      },
      {
        "name": "white",
        "hex": "#F2F2F2",
        "share": 0.02
      }
    ],
    "pattern": "solid",
    "fit": "slim",
    "material": t('Baumwolle'),
    "seasons": [
      "spring",
      "summer",
      "autumn"
    ],
    "occasions": [
      "casual",
      "lounge",
      "sporty"
    ],
    "formality": 1,
    "styleTags": [
      "basic",
      "minimalistisch",
      "lässig"
    ],
    "price": 39.95
  },
  {
    "key": "d29",
    "aspect": 1.011,
    "category": "accessories",
    "subcategory": t('Baskenmütze'),
    "name": t('Weiße Strick-Baskenmütze'),
    "colors": [
      {
        "name": "white",
        "hex": "#EDEDEA",
        "share": 1
      }
    ],
    "pattern": "other",
    "fit": "regular",
    "material": t('Strick (Acryl/Baumwolle)'),
    "seasons": [
      "autumn",
      "winter",
      "spring"
    ],
    "occasions": [
      "casual",
      "date"
    ],
    "formality": 2,
    "styleTags": [
      "romantisch",
      "feminin",
      "verspielt"
    ],
    "price": 14.99
  },
  {
    "key": "d30",
    "aspect": 0.696,
    "category": "accessories",
    "subcategory": t('Baseballcap'),
    "name": t('Gelb-grüne Baseballcap mit FH-Logo'),
    "colors": [
      {
        "name": "mustard",
        "hex": "#E8A91C",
        "share": 0.6
      },
      {
        "name": "green",
        "hex": "#1F3A2A",
        "share": 0.3
      },
      {
        "name": "black",
        "hex": "#1A1A1A",
        "share": 0.1
      }
    ],
    "pattern": "print",
    "fit": "regular",
    "material": t('Polyester'),
    "seasons": [
      "spring",
      "summer",
      "autumn"
    ],
    "occasions": [
      "casual",
      "sporty"
    ],
    "formality": 1,
    "styleTags": [
      "sportlich",
      "streetwear",
      "lässig"
    ]
  },
  {
    "key": "d31",
    "aspect": 1.333,
    "category": "accessories",
    "subcategory": t('Fischerhut'),
    "name": t('Blauer Fischerhut'),
    "colors": [
      {
        "name": "blue",
        "hex": "#1E3FA8",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Baumwolle'),
    "seasons": [
      "spring",
      "summer"
    ],
    "occasions": [
      "casual",
      "sporty"
    ],
    "formality": 1,
    "styleTags": [
      "lässig",
      "streetwear",
      "sportlich"
    ],
    "price": 14.99
  },
  {
    "key": "d32",
    "aspect": 0.905,
    "category": "bags",
    "subcategory": t('Handtasche'),
    "name": t('Cognacfarbene Leder-Handtasche'),
    "colors": [
      {
        "name": "camel",
        "hex": "#A4552B",
        "share": 1
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Leder'),
    "seasons": [
      "spring",
      "summer",
      "autumn",
      "winter"
    ],
    "occasions": [
      "business",
      "business_casual",
      "casual",
      "date"
    ],
    "formality": 4,
    "styleTags": [
      "klassisch",
      "elegant"
    ],
    "bagSize": "medium"
  },
  {
    "key": "d33",
    "aspect": 0.683,
    "category": "bags",
    "subcategory": t('Clutch'),
    "name": t('Schwarze Clutch mit Goldkette'),
    "colors": [
      {
        "name": "black",
        "hex": "#17171A",
        "share": 0.95
      },
      {
        "name": "gold",
        "hex": "#C8A951",
        "share": 0.05
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Leder'),
    "seasons": [
      "spring",
      "summer",
      "autumn",
      "winter"
    ],
    "occasions": [
      "evening",
      "festive",
      "date"
    ],
    "formality": 5,
    "styleTags": [
      "elegant",
      "minimalistisch"
    ],
    "bagSize": "mini"
  },
  {
    "key": "d34",
    "aspect": 0.85,
    "category": "bags",
    "subcategory": t('Shopper'),
    "name": t('Beiger Canvas-Shopper'),
    "colors": [
      {
        "name": "beige",
        "hex": "#E3D7BF",
        "share": 0.85
      },
      {
        "name": "camel",
        "hex": "#A4552B",
        "share": 0.15
      }
    ],
    "pattern": "solid",
    "fit": "regular",
    "material": t('Canvas, Leder'),
    "seasons": [
      "spring",
      "summer",
      "autumn",
      "winter"
    ],
    "occasions": [
      "casual",
      "business_casual",
      "sporty",
      "lounge"
    ],
    "formality": 2,
    "styleTags": [
      "lässig",
      "praktisch"
    ],
    "bagSize": "large"
  }
];
