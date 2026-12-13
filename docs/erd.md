# Структура бази даних

Згенеровано командою `npm run db:erd` з `server/prisma/schema.prisma`.

![ER-діаграма](erd.svg)

- **Enterprise** - Паспорт підприємства
- **Unit** - Таблиця «Підприємство» (рис. 1.1): структурні одиниці та їх ієрархія
- **Resource** - Довідник «Ресурс» (табл. 1.4)
- **Tariff** - Довідник «Тариф» (табл. 1.5)
- **UnitResource** - Ресурси, які обліковує структурна одиниця, і межі генерації помісячних обсягів
- **Consumption** - Таблиця «Споживання ресурсів» (табл. 1.6) у довгому форматі: один рядок на місяць
- **Temperature** - Середня місячна температура довкілля (рядок табл. 1.7)
- **WorkingDays** - Відпрацьовані дні підрозділу за місяць (ЛР2)
- **UnitExpenses** - Загальні витрати підрозділу за місяць, грн (ЛР2)
- **IndoorTemperature** - Середньомісячна температура в приміщенні, °C (ЛР2). Температура довкілля - у Temperature
- **Co2Emission** - Облік викидів CO2 листових підрозділів, т (ЛР2)
- **IndicatorResult** - Збережені результати розрахунку енергетичних індикаторів (ЛР2)
- **SavedChart** - Збережений графік: параметри побудови, зміни експерта і коментарі (ЛР3)
- **ExpertComment** - Експертна оцінка графіка; історія - усі коментарі за датою (ЛР3)
- **Report** - Звіт з набору графіків (ЛР3)
- **ReportFigure** - Рисунок звіту: позиція задає номер рисунка (ЛР3)

```mermaid
erDiagram
  Enterprise {
    Int id PK
    String fullName
    String shortName
    String edrpou
    String address
    String kved
    Int employees
    Int employeesYear
    String sources
  }
  Unit {
    Int id PK
    String name
    UnitType type
    Int parentId FK
    Int enterpriseId FK
    Decimal heatedArea
    Decimal litArea
    Int staffCount
    WorkSchedule workSchedule
  }
  Resource {
    Int id PK
    String code UK
    String name UK
    String unit
    ResourceKind kind
    Int sortOrder
    Decimal energyKwhFactor
    Decimal co2Factor
  }
  Tariff {
    Int id PK
    Int resourceId FK
    DateTime validFrom
    DateTime validTo
    Decimal price
  }
  UnitResource {
    Int unitId PK,FK
    Int resourceId PK,FK
    Decimal minMonthly
    Decimal maxMonthly
    DateTime activeFrom
  }
  Consumption {
    Int id PK
    Int unitId FK
    Int resourceId FK
    Int year
    Int month
    Decimal value
    Boolean isManual
    DateTime updatedAt
  }
  Temperature {
    Int year PK
    Int month PK
    Decimal value
  }
  WorkingDays {
    Int unitId PK,FK
    Int year PK
    Int month PK
    Int days
    Boolean isManual
  }
  UnitExpenses {
    Int unitId PK,FK
    Int year PK
    Int month PK
    Decimal amount
    Boolean isManual
  }
  IndoorTemperature {
    Int unitId PK,FK
    Int year PK
    Int month PK
    Decimal value
  }
  Co2Emission {
    Int unitId PK,FK
    Int year PK
    Int month PK
    Decimal tonnes
    DateTime calculatedAt
  }
  IndicatorResult {
    Int id PK
    String code
    Int unitId FK
    Int resourceId FK
    Int year
    Int month
    Decimal value
    Json extra
    DateTime calculatedAt
  }
  SavedChart {
    Int id PK
    ChartType type
    String title
    Json params
    Json overrides
    DateTime createdAt
    DateTime updatedAt
  }
  ExpertComment {
    Int id PK
    Int chartId FK
    String text
    DateTime createdAt
  }
  Report {
    Int id PK
    String title
    DateTime createdAt
    DateTime updatedAt
  }
  ReportFigure {
    Int id PK
    Int reportId FK
    Int chartId FK
    Int position
  }
  Unit ||--o{ Unit : "parentId"
  Enterprise ||--o{ Unit : "enterpriseId"
  Resource ||--o{ Tariff : "resourceId"
  Unit ||--o{ UnitResource : "unitId"
  Resource ||--o{ UnitResource : "resourceId"
  Unit ||--o{ Consumption : "unitId"
  Resource ||--o{ Consumption : "resourceId"
  Unit ||--o{ WorkingDays : "unitId"
  Unit ||--o{ UnitExpenses : "unitId"
  Unit ||--o{ IndoorTemperature : "unitId"
  Unit ||--o{ Co2Emission : "unitId"
  Unit ||--o{ IndicatorResult : "unitId"
  Resource ||--o{ IndicatorResult : "resourceId"
  SavedChart ||--o{ ExpertComment : "chartId"
  Report ||--o{ ReportFigure : "reportId"
  SavedChart ||--o{ ReportFigure : "chartId"
```
