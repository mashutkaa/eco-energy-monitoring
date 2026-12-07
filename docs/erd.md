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
  }
  Resource {
    Int id PK
    String code UK
    String name UK
    String unit
    ResourceKind kind
    Int sortOrder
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
  Unit ||--o{ Unit : "parentId"
  Enterprise ||--o{ Unit : "enterpriseId"
  Resource ||--o{ Tariff : "resourceId"
  Unit ||--o{ UnitResource : "unitId"
  Resource ||--o{ UnitResource : "resourceId"
  Unit ||--o{ Consumption : "unitId"
  Resource ||--o{ Consumption : "resourceId"
```
