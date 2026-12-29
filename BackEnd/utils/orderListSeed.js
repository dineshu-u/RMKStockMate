// Order Lists master data, extracted from RMKGROUPS-MESS-ITEMS.xlsx
// (PURCHASE and SOAP LIST sheets) by script — do not hand-edit the
// item arrays; re-extract from the workbook if it changes.
//
// Purchase: 199 items under 6 categories; default units are parsed
// from the quantity suffixes in the sheet (50kg -> kg, 3bag -> bag,
// 72bot -> bot, ...), defaulting to kg when blank. Row 51 OMAM has a
// blank S.No in the sheet but is item #45 in DAL & SPICES.
// Soap: the 27 staff rows of SOAP LIST (no categories/units).

const DEFAULT_UNITS = ["kg","bag","pkt","doz","tin","box","nos","cases","ltr","gm","bot","bundle"];

const PURCHASE_CATALOG_SEED = [
  {
    "category": "POOJA ITEMS",
    "item_name": "TURMERIC POWDER",
    "default_unit": "kg",
    "sort_order": 1
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "TURMERIC POWDER-GOPURAM",
    "default_unit": "kg",
    "sort_order": 2
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "KUM KUM",
    "default_unit": "kg",
    "sort_order": 3
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "KUM KUM-GOPURAM",
    "default_unit": "kg",
    "sort_order": 4
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "AGARBATHI",
    "default_unit": "doz",
    "sort_order": 5
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "KATTI KARPOORAM(BIG)",
    "default_unit": "kg",
    "sort_order": 6
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "KATTI KARPOORAM(SMALL)",
    "default_unit": "kg",
    "sort_order": 7
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "COMPUTER SAMBARANI",
    "default_unit": "pkt",
    "sort_order": 8
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "SANDAL TABLET",
    "default_unit": "kg",
    "sort_order": 9
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "VIBOOTHY(50gms)",
    "default_unit": "kg",
    "sort_order": 10
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "SEEYAKAI POWDER",
    "default_unit": "kg",
    "sort_order": 11
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "KATHAMBA THOOL",
    "default_unit": "kg",
    "sort_order": 12
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "THIRI PANCHI",
    "default_unit": "pkt",
    "sort_order": 13
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "ROSE WATER",
    "default_unit": "kg",
    "sort_order": 14
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "POONOOL",
    "default_unit": "pkt",
    "sort_order": 15
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "KOLAMAVU",
    "default_unit": "bag",
    "sort_order": 16
  },
  {
    "category": "POOJA ITEMS",
    "item_name": "COLOUR KOLAMAVU",
    "default_unit": "pkt",
    "sort_order": 17
  },
  {
    "category": "DAL & SPICES",
    "item_name": "BASMATHI RICE",
    "default_unit": "kg",
    "sort_order": 18
  },
  {
    "category": "DAL & SPICES",
    "item_name": "TOOR DAL",
    "default_unit": "kg",
    "sort_order": 19
  },
  {
    "category": "DAL & SPICES",
    "item_name": "MOONG DAL",
    "default_unit": "kg",
    "sort_order": 20
  },
  {
    "category": "DAL & SPICES",
    "item_name": "URAD DAL",
    "default_unit": "kg",
    "sort_order": 21
  },
  {
    "category": "DAL & SPICES",
    "item_name": "GRAM DAL",
    "default_unit": "kg",
    "sort_order": 22
  },
  {
    "category": "DAL & SPICES",
    "item_name": "MASOOR DAL",
    "default_unit": "kg",
    "sort_order": 23
  },
  {
    "category": "DAL & SPICES",
    "item_name": "FRIED GRAM DAL",
    "default_unit": "kg",
    "sort_order": 24
  },
  {
    "category": "DAL & SPICES",
    "item_name": "SUGAR",
    "default_unit": "kg",
    "sort_order": 25
  },
  {
    "category": "DAL & SPICES",
    "item_name": "RED CHILLY(LONG)",
    "default_unit": "bag",
    "sort_order": 26
  },
  {
    "category": "DAL & SPICES",
    "item_name": "RED CHILLY(gundU)",
    "default_unit": "bag",
    "sort_order": 27
  },
  {
    "category": "DAL & SPICES",
    "item_name": "KASHMIRI CHILLI POWDER",
    "default_unit": "kg",
    "sort_order": 28
  },
  {
    "category": "DAL & SPICES",
    "item_name": "DHANIYA",
    "default_unit": "bag",
    "sort_order": 29
  },
  {
    "category": "DAL & SPICES",
    "item_name": "MUSTARD",
    "default_unit": "kg",
    "sort_order": 30
  },
  {
    "category": "DAL & SPICES",
    "item_name": "BLACK PEPPER",
    "default_unit": "kg",
    "sort_order": 31
  },
  {
    "category": "DAL & SPICES",
    "item_name": "SOMPH",
    "default_unit": "kg",
    "sort_order": 32
  },
  {
    "category": "DAL & SPICES",
    "item_name": "JEERA",
    "default_unit": "kg",
    "sort_order": 33
  },
  {
    "category": "DAL & SPICES",
    "item_name": "VENDHYAM",
    "default_unit": "kg",
    "sort_order": 34
  },
  {
    "category": "DAL & SPICES",
    "item_name": "KASAKASA",
    "default_unit": "kg",
    "sort_order": 35
  },
  {
    "category": "DAL & SPICES",
    "item_name": "ASAFOTIDIA(KATTI)",
    "default_unit": "bag",
    "sort_order": 36
  },
  {
    "category": "DAL & SPICES",
    "item_name": "ASAFOTIDIA(POWDER)",
    "default_unit": "tin",
    "sort_order": 37
  },
  {
    "category": "DAL & SPICES",
    "item_name": "CARDAMOM",
    "default_unit": "kg",
    "sort_order": 38
  },
  {
    "category": "DAL & SPICES",
    "item_name": "CARDAMOM POWDER",
    "default_unit": "kg",
    "sort_order": 39
  },
  {
    "category": "DAL & SPICES",
    "item_name": "CLOVES",
    "default_unit": "kg",
    "sort_order": 40
  },
  {
    "category": "DAL & SPICES",
    "item_name": "JATHIKA",
    "default_unit": "kg",
    "sort_order": 41
  },
  {
    "category": "DAL & SPICES",
    "item_name": "MARATI MOKKU",
    "default_unit": "kg",
    "sort_order": 42
  },
  {
    "category": "DAL & SPICES",
    "item_name": "BIRINJI LEAF",
    "default_unit": "kg",
    "sort_order": 43
  },
  {
    "category": "DAL & SPICES",
    "item_name": "KASOORI METHI",
    "default_unit": "kg",
    "sort_order": 44
  },
  {
    "category": "DAL & SPICES",
    "item_name": "OMAM",
    "default_unit": "kg",
    "sort_order": 45
  },
  {
    "category": "DAL & SPICES",
    "item_name": "AVAL NICE",
    "default_unit": "kg",
    "sort_order": 46
  },
  {
    "category": "DAL & SPICES",
    "item_name": "PORI",
    "default_unit": "bag",
    "sort_order": 47
  },
  {
    "category": "DAL & SPICES",
    "item_name": "CHANNA(WHITE)",
    "default_unit": "bag",
    "sort_order": 48
  },
  {
    "category": "DAL & SPICES",
    "item_name": "CHANNA(BLACK)",
    "default_unit": "kg",
    "sort_order": 49
  },
  {
    "category": "DAL & SPICES",
    "item_name": "PACHAI PAYIRU",
    "default_unit": "kg",
    "sort_order": 50
  },
  {
    "category": "DAL & SPICES",
    "item_name": "TAMARIND",
    "default_unit": "bag",
    "sort_order": 51
  },
  {
    "category": "DAL & SPICES",
    "item_name": "GREEN PEAS",
    "default_unit": "kg",
    "sort_order": 52
  },
  {
    "category": "DAL & SPICES",
    "item_name": "MORE MILAGA",
    "default_unit": "kg",
    "sort_order": 53
  },
  {
    "category": "DAL & SPICES",
    "item_name": "KARAMANI WHITE",
    "default_unit": "kg",
    "sort_order": 54
  },
  {
    "category": "DAL & SPICES",
    "item_name": "JAGGRI",
    "default_unit": "kg",
    "sort_order": 55
  },
  {
    "category": "DAL & SPICES",
    "item_name": "KARAMANI BLACK",
    "default_unit": "kg",
    "sort_order": 56
  },
  {
    "category": "DAL & SPICES",
    "item_name": "VERMISILI ROASTED",
    "default_unit": "bag",
    "sort_order": 57
  },
  {
    "category": "DAL & SPICES",
    "item_name": "JAVARASI KANNADI",
    "default_unit": "kg",
    "sort_order": 58
  },
  {
    "category": "DAL & SPICES",
    "item_name": "NATTU SAKKARAI",
    "default_unit": "bag",
    "sort_order": 59
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "CASHEWNUT(SPLIT)",
    "default_unit": "tin",
    "sort_order": 60
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "CASHEWNUT(BROKEN)",
    "default_unit": "tin",
    "sort_order": 61
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "ALMOND",
    "default_unit": "kg",
    "sort_order": 62
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "PISTA",
    "default_unit": "kg",
    "sort_order": 63
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "VELLARI SEEDS",
    "default_unit": "kg",
    "sort_order": 64
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "SARAPARUPPU",
    "default_unit": "kg",
    "sort_order": 65
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "DRY GRAPES",
    "default_unit": "kg",
    "sort_order": 66
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "GROUND NUTS",
    "default_unit": "kg",
    "sort_order": 67
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "ROSE ESSENCE",
    "default_unit": "kg",
    "sort_order": 68
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "KESARI COLOUR",
    "default_unit": "kg",
    "sort_order": 69
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "ORANGE RED",
    "default_unit": "tin",
    "sort_order": 70
  },
  {
    "category": "NUTS & ESSENCE",
    "item_name": "LEMON YELLOW",
    "default_unit": "kg",
    "sort_order": 71
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "COCUNUT OIL",
    "default_unit": "kg",
    "sort_order": 72
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "GINGELY OIL",
    "default_unit": "tin",
    "sort_order": 73
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "SAFFOLA OIL",
    "default_unit": "kg",
    "sort_order": 74
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "GHEE 15KG",
    "default_unit": "tin",
    "sort_order": 75
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "GHEE 100GM",
    "default_unit": "pkt",
    "sort_order": 76
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "ROCK SALT",
    "default_unit": "bag",
    "sort_order": 77
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "TATA SALT",
    "default_unit": "bag",
    "sort_order": 78
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "BLACK SALT",
    "default_unit": "kg",
    "sort_order": 79
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "LEMON SALT",
    "default_unit": "kg",
    "sort_order": 80
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "ATTA",
    "default_unit": "kg",
    "sort_order": 81
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "MAIDA",
    "default_unit": "kg",
    "sort_order": 82
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "RAVA",
    "default_unit": "kg",
    "sort_order": 83
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "CORNFLOUR",
    "default_unit": "kg",
    "sort_order": 84
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "CHANNA MASALA",
    "default_unit": "kg",
    "sort_order": 85
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "CHAT MASALA",
    "default_unit": "kg",
    "sort_order": 86
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "ASHIRWARD ATTA",
    "default_unit": "kg",
    "sort_order": 87
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "RAGI FLOUR",
    "default_unit": "kg",
    "sort_order": 88
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "SAMBA RAVA",
    "default_unit": "kg",
    "sort_order": 89
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "TOMATO SAUCE",
    "default_unit": "bot",
    "sort_order": 90
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "CHILLI SAUCE",
    "default_unit": "bot",
    "sort_order": 91
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "SOYA SAUCE",
    "default_unit": "kg",
    "sort_order": 92
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "VINEGAR",
    "default_unit": "box",
    "sort_order": 93
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "TOMATO SOUP",
    "default_unit": "pkt",
    "sort_order": 94
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "SWEET CORN SOUP",
    "default_unit": "kg",
    "sort_order": 95
  },
  {
    "category": "OIL/SALT/FLOUR/SAUCES",
    "item_name": "SWEET CORN TIN",
    "default_unit": "kg",
    "sort_order": 96
  },
  {
    "category": "BEVERAGES",
    "item_name": "BOOST",
    "default_unit": "kg",
    "sort_order": 97
  },
  {
    "category": "BEVERAGES",
    "item_name": "BOURNVITA",
    "default_unit": "kg",
    "sort_order": 98
  },
  {
    "category": "BEVERAGES",
    "item_name": "HORLICKS",
    "default_unit": "kg",
    "sort_order": 99
  },
  {
    "category": "BEVERAGES",
    "item_name": "COMPLAN",
    "default_unit": "kg",
    "sort_order": 100
  },
  {
    "category": "BEVERAGES",
    "item_name": "CORNFLAKES NORMAL",
    "default_unit": "box",
    "sort_order": 101
  },
  {
    "category": "BEVERAGES",
    "item_name": "CHOCOS",
    "default_unit": "box",
    "sort_order": 102
  },
  {
    "category": "BEVERAGES",
    "item_name": "BRU COFFEE",
    "default_unit": "kg",
    "sort_order": 103
  },
  {
    "category": "BEVERAGES",
    "item_name": "COFFEE POWDER LEO",
    "default_unit": "kg",
    "sort_order": 104
  },
  {
    "category": "BEVERAGES",
    "item_name": "CINNAMON",
    "default_unit": "kg",
    "sort_order": 105
  },
  {
    "category": "BEVERAGES",
    "item_name": "AMULYA",
    "default_unit": "kg",
    "sort_order": 106
  },
  {
    "category": "OTHERS",
    "item_name": "PACHAI KARPOORAM",
    "default_unit": "kg",
    "sort_order": 107
  },
  {
    "category": "OTHERS",
    "item_name": "SUPARI",
    "default_unit": "kg",
    "sort_order": 108
  },
  {
    "category": "OTHERS",
    "item_name": "SWEET SOMPH",
    "default_unit": "kg",
    "sort_order": 109
  },
  {
    "category": "OTHERS",
    "item_name": "DIAMOND KARKANDU",
    "default_unit": "kg",
    "sort_order": 110
  },
  {
    "category": "OTHERS",
    "item_name": "WHITE PEAS",
    "default_unit": "kg",
    "sort_order": 111
  },
  {
    "category": "OTHERS",
    "item_name": "MOCCHAI",
    "default_unit": "kg",
    "sort_order": 112
  },
  {
    "category": "OTHERS",
    "item_name": "MILK MAID",
    "default_unit": "tin",
    "sort_order": 113
  },
  {
    "category": "OTHERS",
    "item_name": "WHITE TILL",
    "default_unit": "kg",
    "sort_order": 114
  },
  {
    "category": "OTHERS",
    "item_name": "BLACK TILL",
    "default_unit": "kg",
    "sort_order": 115
  },
  {
    "category": "OTHERS",
    "item_name": "BAKING POWDER",
    "default_unit": "kg",
    "sort_order": 116
  },
  {
    "category": "OTHERS",
    "item_name": "MATCH BOX",
    "default_unit": "bundle",
    "sort_order": 117
  },
  {
    "category": "OTHERS",
    "item_name": "TAJ MAHAL TEA",
    "default_unit": "kg",
    "sort_order": 118
  },
  {
    "category": "OTHERS",
    "item_name": "GREEN TEA BAG LEMON",
    "default_unit": "kg",
    "sort_order": 119
  },
  {
    "category": "OTHERS",
    "item_name": "GREEN TEA DIP",
    "default_unit": "kg",
    "sort_order": 120
  },
  {
    "category": "OTHERS",
    "item_name": "BAKERY MAIDA",
    "default_unit": "kg",
    "sort_order": 121
  },
  {
    "category": "OTHERS",
    "item_name": "NESCAFE SUNRISE",
    "default_unit": "kg",
    "sort_order": 122
  },
  {
    "category": "OTHERS",
    "item_name": "WHEAT SAMBA",
    "default_unit": "kg",
    "sort_order": 123
  },
  {
    "category": "OTHERS",
    "item_name": "APPA SODA",
    "default_unit": "kg",
    "sort_order": 124
  },
  {
    "category": "OTHERS",
    "item_name": "SUKKU",
    "default_unit": "kg",
    "sort_order": 125
  },
  {
    "category": "OTHERS",
    "item_name": "HIT RED",
    "default_unit": "kg",
    "sort_order": 126
  },
  {
    "category": "OTHERS",
    "item_name": "HIT BLACK",
    "default_unit": "tin",
    "sort_order": 127
  },
  {
    "category": "OTHERS",
    "item_name": "SANAL",
    "default_unit": "kg",
    "sort_order": 128
  },
  {
    "category": "OTHERS",
    "item_name": "KAMBU",
    "default_unit": "kg",
    "sort_order": 129
  },
  {
    "category": "OTHERS",
    "item_name": "RAGI",
    "default_unit": "kg",
    "sort_order": 130
  },
  {
    "category": "OTHERS",
    "item_name": "HONEY",
    "default_unit": "kg",
    "sort_order": 131
  },
  {
    "category": "OTHERS",
    "item_name": "ROYAL CANNINE MOTHER",
    "default_unit": "bag",
    "sort_order": 132
  },
  {
    "category": "OTHERS",
    "item_name": "ROYAL CANNINE JUNIOR",
    "default_unit": "bag",
    "sort_order": 133
  },
  {
    "category": "OTHERS",
    "item_name": "THINAI",
    "default_unit": "kg",
    "sort_order": 134
  },
  {
    "category": "OTHERS",
    "item_name": "3 ROSES TEA",
    "default_unit": "kg",
    "sort_order": 135
  },
  {
    "category": "OTHERS",
    "item_name": "DOUBLE BEANS",
    "default_unit": "kg",
    "sort_order": 136
  },
  {
    "category": "OTHERS",
    "item_name": "CHOLAM",
    "default_unit": "kg",
    "sort_order": 137
  },
  {
    "category": "OTHERS",
    "item_name": "TEA STRAINER",
    "default_unit": "nos",
    "sort_order": 138
  },
  {
    "category": "OTHERS",
    "item_name": "DETTOL HANDWASH",
    "default_unit": "nos",
    "sort_order": 139
  },
  {
    "category": "OTHERS",
    "item_name": "MIXED FRUIT JAM 4KG",
    "default_unit": "kg",
    "sort_order": 140
  },
  {
    "category": "OTHERS",
    "item_name": "AMULBUTTER",
    "default_unit": "kg",
    "sort_order": 141
  },
  {
    "category": "OTHERS",
    "item_name": "PANEER",
    "default_unit": "kg",
    "sort_order": 142
  },
  {
    "category": "OTHERS",
    "item_name": "KHOVA",
    "default_unit": "kg",
    "sort_order": 143
  },
  {
    "category": "OTHERS",
    "item_name": "CHEESE",
    "default_unit": "kg",
    "sort_order": 144
  },
  {
    "category": "OTHERS",
    "item_name": "PASTA",
    "default_unit": "kg",
    "sort_order": 145
  },
  {
    "category": "OTHERS",
    "item_name": "NOODLES",
    "default_unit": "kg",
    "sort_order": 146
  },
  {
    "category": "OTHERS",
    "item_name": "TEA TUMBLER 150ml",
    "default_unit": "box",
    "sort_order": 147
  },
  {
    "category": "OTHERS",
    "item_name": "TAURPAULENE",
    "default_unit": "kg",
    "sort_order": 148
  },
  {
    "category": "OTHERS",
    "item_name": "KARUPATTI",
    "default_unit": "kg",
    "sort_order": 149
  },
  {
    "category": "OTHERS",
    "item_name": "GLUCOSE",
    "default_unit": "kg",
    "sort_order": 150
  },
  {
    "category": "OTHERS",
    "item_name": "RAJMA",
    "default_unit": "kg",
    "sort_order": 151
  },
  {
    "category": "OTHERS",
    "item_name": "BLACK URAD DAL",
    "default_unit": "kg",
    "sort_order": 152
  },
  {
    "category": "OTHERS",
    "item_name": "BATTERY",
    "default_unit": "nos",
    "sort_order": 153
  },
  {
    "category": "OTHERS",
    "item_name": "APPALAM LONG",
    "default_unit": "kg",
    "sort_order": 154
  },
  {
    "category": "OTHERS",
    "item_name": "VADAMS",
    "default_unit": "kg",
    "sort_order": 155
  },
  {
    "category": "OTHERS",
    "item_name": "REMOTE BATTERY",
    "default_unit": "nos",
    "sort_order": 156
  },
  {
    "category": "OTHERS",
    "item_name": "PINEAPPLE JAM KISSAN",
    "default_unit": "kg",
    "sort_order": 157
  },
  {
    "category": "OTHERS",
    "item_name": "BUTTER WHITE",
    "default_unit": "kg",
    "sort_order": 158
  },
  {
    "category": "OTHERS",
    "item_name": "DATES LION",
    "default_unit": "kg",
    "sort_order": 159
  },
  {
    "category": "OTHERS",
    "item_name": "panankarkandu",
    "default_unit": "kg",
    "sort_order": 160
  },
  {
    "category": "OTHERS",
    "item_name": "DOG SHAPOO pet shine",
    "default_unit": "nos",
    "sort_order": 161
  },
  {
    "category": "OTHERS",
    "item_name": "NOOL THIRI",
    "default_unit": "pkt",
    "sort_order": 162
  },
  {
    "category": "OTHERS",
    "item_name": "PAVBAJI MASALA",
    "default_unit": "kg",
    "sort_order": 163
  },
  {
    "category": "OTHERS",
    "item_name": "GARAM MASALA",
    "default_unit": "kg",
    "sort_order": 164
  },
  {
    "category": "OTHERS",
    "item_name": "RASANA ORANGE",
    "default_unit": "kg",
    "sort_order": 165
  },
  {
    "category": "OTHERS",
    "item_name": "RASANA LEMON",
    "default_unit": "kg",
    "sort_order": 166
  },
  {
    "category": "OTHERS",
    "item_name": "GREEN TEA TETLEY",
    "default_unit": "kg",
    "sort_order": 167
  },
  {
    "category": "OTHERS",
    "item_name": "STEAMED CORN",
    "default_unit": "kg",
    "sort_order": 168
  },
  {
    "category": "OTHERS",
    "item_name": "VEGETABLE SOUP",
    "default_unit": "kg",
    "sort_order": 169
  },
  {
    "category": "OTHERS",
    "item_name": "PAPER TUMBLER 250ml",
    "default_unit": "kg",
    "sort_order": 170
  },
  {
    "category": "OTHERS",
    "item_name": "MURAM",
    "default_unit": "kg",
    "sort_order": 171
  },
  {
    "category": "OTHERS",
    "item_name": "RED CHILLI SAUCE",
    "default_unit": "box",
    "sort_order": 172
  },
  {
    "category": "OTHERS",
    "item_name": "CASHEWNUT FULL",
    "default_unit": "tin",
    "sort_order": 173
  },
  {
    "category": "OTHERS",
    "item_name": "MUSTARD OIL",
    "default_unit": "kg",
    "sort_order": 174
  },
  {
    "category": "OTHERS",
    "item_name": "SAJEERA",
    "default_unit": "kg",
    "sort_order": 175
  },
  {
    "category": "OTHERS",
    "item_name": "MAT CH BOX HOMELITE",
    "default_unit": "nos",
    "sort_order": 176
  },
  {
    "category": "OTHERS",
    "item_name": "CORNFLAKES MIXTURE",
    "default_unit": "kg",
    "sort_order": 177
  },
  {
    "category": "OTHERS",
    "item_name": "SAKTHI CHILLI POWDER",
    "default_unit": "kg",
    "sort_order": 178
  },
  {
    "category": "OTHERS",
    "item_name": "gaGARBAGE COVER 36/48",
    "default_unit": "nos",
    "sort_order": 179
  },
  {
    "category": "OTHERS",
    "item_name": "CORNFLAKES STRAWBERY",
    "default_unit": "kg",
    "sort_order": 180
  },
  {
    "category": "OTHERS",
    "item_name": "DUSTBIN COVER20/26",
    "default_unit": "kg",
    "sort_order": 181
  },
  {
    "category": "OTHERS",
    "item_name": "BUST BIN COVER 16/20",
    "default_unit": "kg",
    "sort_order": 182
  },
  {
    "category": "OTHERS",
    "item_name": "SWEET CHILLI SAUCE",
    "default_unit": "box",
    "sort_order": 183
  },
  {
    "category": "OTHERS",
    "item_name": "BLACK TEA",
    "default_unit": "kg",
    "sort_order": 184
  },
  {
    "category": "OTHERS",
    "item_name": "CASHEWNUT 1/8",
    "default_unit": "kg",
    "sort_order": 185
  },
  {
    "category": "OTHERS",
    "item_name": "SUKKU POWDER",
    "default_unit": "kg",
    "sort_order": 186
  },
  {
    "category": "OTHERS",
    "item_name": "ANNASIPOO",
    "default_unit": "kg",
    "sort_order": 187
  },
  {
    "category": "OTHERS",
    "item_name": "WATER BOTTLE BISLERI SMALL",
    "default_unit": "cases",
    "sort_order": 188
  },
  {
    "category": "OTHERS",
    "item_name": "coke fanta",
    "default_unit": "kg",
    "sort_order": 189
  },
  {
    "category": "OTHERS",
    "item_name": "MAGGIE FAMILY PACK",
    "default_unit": "kg",
    "sort_order": 190
  },
  {
    "category": "OTHERS",
    "item_name": "CORNFLAKES HONEY",
    "default_unit": "kg",
    "sort_order": 191
  },
  {
    "category": "OTHERS",
    "item_name": "SCEZWAN SAUCE",
    "default_unit": "box",
    "sort_order": 192
  },
  {
    "category": "OTHERS",
    "item_name": "CHOLAM american popcorn",
    "default_unit": "kg",
    "sort_order": 193
  },
  {
    "category": "OTHERS",
    "item_name": "JATHIBATRI",
    "default_unit": "kg",
    "sort_order": 194
  },
  {
    "category": "OTHERS",
    "item_name": "KALPASI",
    "default_unit": "kg",
    "sort_order": 195
  },
  {
    "category": "OTHERS",
    "item_name": "CHICKEN MASALA POWDER SAKTHI",
    "default_unit": "kg",
    "sort_order": 196
  },
  {
    "category": "OTHERS",
    "item_name": "MUTTON MASALA SAKTHI",
    "default_unit": "kg",
    "sort_order": 197
  },
  {
    "category": "OTHERS",
    "item_name": "WHITE PEPPER POWDER",
    "default_unit": "kg",
    "sort_order": 198
  },
  {
    "category": "OTHERS",
    "item_name": "TETLEY GREEN TEA DIP",
    "default_unit": "pkt",
    "sort_order": 199
  }
];

const SOAP_CATALOG_SEED = [
  {
    "category": null,
    "item_name": "KITCHEN COOK",
    "default_unit": null,
    "sort_order": 1
  },
  {
    "category": null,
    "item_name": "BAKERY & ICE CREAM",
    "default_unit": null,
    "sort_order": 2
  },
  {
    "category": null,
    "item_name": "SUPPLIERS",
    "default_unit": null,
    "sort_order": 3
  },
  {
    "category": null,
    "item_name": "OTHERS",
    "default_unit": null,
    "sort_order": 4
  },
  {
    "category": null,
    "item_name": "CLEANERS",
    "default_unit": null,
    "sort_order": 5
  },
  {
    "category": null,
    "item_name": "SWEEPERS",
    "default_unit": null,
    "sort_order": 6
  },
  {
    "category": null,
    "item_name": "BATHROOM GENTS",
    "default_unit": null,
    "sort_order": 7
  },
  {
    "category": null,
    "item_name": "BATHROOM LADIES",
    "default_unit": null,
    "sort_order": 8
  },
  {
    "category": null,
    "item_name": "GARDEN GENTS",
    "default_unit": null,
    "sort_order": 9
  },
  {
    "category": null,
    "item_name": "GARDEN LADIES",
    "default_unit": null,
    "sort_order": 10
  },
  {
    "category": null,
    "item_name": "SPRAYERS",
    "default_unit": null,
    "sort_order": 11
  },
  {
    "category": null,
    "item_name": "ELECTRICIAN",
    "default_unit": null,
    "sort_order": 12
  },
  {
    "category": null,
    "item_name": "PLUMBER",
    "default_unit": null,
    "sort_order": 13
  },
  {
    "category": null,
    "item_name": "PETROL BUNK",
    "default_unit": null,
    "sort_order": 14
  },
  {
    "category": null,
    "item_name": "BARBER",
    "default_unit": null,
    "sort_order": 15
  },
  {
    "category": null,
    "item_name": "WASHERMEN",
    "default_unit": null,
    "sort_order": 16
  },
  {
    "category": null,
    "item_name": "MECHANICS",
    "default_unit": null,
    "sort_order": 17
  },
  {
    "category": null,
    "item_name": "BUS DRIVERS",
    "default_unit": null,
    "sort_order": 18
  },
  {
    "category": null,
    "item_name": "CAR & VAN DRIVERS",
    "default_unit": null,
    "sort_order": 19
  },
  {
    "category": null,
    "item_name": "SITE WORK DRIVERS",
    "default_unit": null,
    "sort_order": 20
  },
  {
    "category": null,
    "item_name": "SECURITES",
    "default_unit": null,
    "sort_order": 21
  },
  {
    "category": null,
    "item_name": "OFFICE ASST",
    "default_unit": null,
    "sort_order": 22
  },
  {
    "category": null,
    "item_name": "ANNA NAGAR",
    "default_unit": null,
    "sort_order": 23
  },
  {
    "category": null,
    "item_name": "SUPERVISORS",
    "default_unit": null,
    "sort_order": 24
  },
  {
    "category": null,
    "item_name": "STP",
    "default_unit": null,
    "sort_order": 25
  },
  {
    "category": null,
    "item_name": "MARKER",
    "default_unit": null,
    "sort_order": 26
  },
  {
    "category": null,
    "item_name": "Canal Workers",
    "default_unit": null,
    "sort_order": 27
  }
];

module.exports = { DEFAULT_UNITS, PURCHASE_CATALOG_SEED, SOAP_CATALOG_SEED };
