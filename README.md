<div align="center">

# 🌱 Clasificación Textural de Suelos y Evaluación de Aptitud de Cultivo
### Basada en humedad, temperatura, pH y conductividad eléctrica

**EQUIPO 07 — FUNDAMENTOS DE DISEÑO (2026-2)**  
*Ingeniería Ambiental • Ingeniería Informática • Ingeniería Industrial*  
**Universidad Peruana Cayetano Heredia (UPCH)**

[![ODS 15](https://img.shields.io/badge/ODS_15-Vida_de_Ecosistemas_Terrestres-56C02B?style=for-the-badge)](https://sdgs.un.org/goals/goal15)
[![ODS 2](https://img.shields.io/badge/ODS_2-Hambre_Cero-DDA63A?style=for-the-badge)](https://sdgs.un.org/goals/goal2)
[![ODS 9](https://img.shields.io/badge/ODS_9-Industria,_Innovación_e_Infraestructura-FD6925?style=for-the-badge)](https://sdgs.un.org/goals/goal9)

</div>

---

## 🌐 Descripción del Equipo

Somos el **Equipo 07** del curso **Fundamentos de Diseño 2026-2**, conformado por estudiantes de las carreras de **Ingeniería Ambiental**, **Ingeniería Informática** e **Ingeniería Industrial** de la Universidad Peruana Cayetano Heredia. Nuestro objetivo es aplicar la metodología de diseño en ingeniería para desarrollar soluciones innovadoras con impacto social, tecnológico y ambiental.

---

## 1. Problemática: Limitaciones en la Clasificación Textural y la Evaluación de Aptitud de Suelos Agrícolas en el Perú

<div align="justify">

En el Perú, el suelo de aptitud agropecuaria es el recurso más escaso del país, pues abarca alrededor del **7%** del territorio y, según la clasificación de uso mayor de ONERN (1985), apenas el **3.8%** es apto para cultivos en limpio y el **2.1%** para cultivos permanentes (9). A esta escasez se suma su deterioro acelerado:

</div>

| Región / Alcance | Situación Crítica del Suelo Agrícola |
| :--- | :--- |
| **Costa Peruana** | Al menos el **40%** presenta salinización y mal drenaje (ej. cuenca baja del río Jequetepeque) (6, 9). |
| **Sierra Peruana** | Más del **60%** sufre erosión de mediana a extrema gravedad (9). |
| **Amazonía Peruana** | Unas **5 millones de hectáreas** han sido abandonadas por pérdida de fertilidad y erosión (9). |
| **Nivel Nacional** | Alrededor de **8 millones de hectáreas** se encuentran severamente erosionadas (9). |

<div align="justify">

Si bien el MIDAGRI advierte que esta clasificación es antigua (9), las cifras permiten dimensionar la magnitud del problema. Dado este panorama, elegir bien qué cultivar en cada parcela es una decisión crítica, ya que depende de conocer la **textura, el pH y la conductividad eléctrica (CE)** del suelo (4, 5).

Sin embargo, en un país con más de **2.2 millones de unidades agropecuarias** (8), la caracterización convencional requiere muestreo de campo y análisis de laboratorio —procesos lentos y laboriosos (2, 3)— cuyos resultados confiables exigen procedimientos de calidad y personal capacitado (1). En consecuencia, su uso rutinario en parcelas pequeñas es limitado y el productor termina decidiendo qué sembrar sin información inmediata sobre su suelo.

### 📌 Delimitación del Problema

- **Población objetivo:** Parcelas agrícolas de pequeños y medianos productores del Perú.
- **Dentro del alcance:** Estimación en campo de la textura del suelo a partir de humedad, temperatura, pH y CE para emitir un diagnóstico preliminar de aptitud hacia un cultivo objetivo.
- **Fuera de alcance:** Medición directa de nutrientes (nitrógeno, carbono, sulfatos) y sustitución de análisis químicos completos de laboratorio.

> **Síntesis:** Existe una falta de herramientas accesibles y rápidas en campo que permitan clasificar la textura del suelo y relacionarla con el pH y la CE para determinar su aptitud frente a un cultivo específico.

</div>

---

## 2. Fundamentos de la Problemática dentro de los Objetivos de Desarrollo Sostenible (ODS)

<div align="justify">

El prototipo aborda la degradación de tierras, la selección adecuada de cultivos y la adopción de soluciones tecnológicas accesibles como ejes centrales, alineándose con la **Agenda 2030** mediante metas e indicadores específicos ajustados al alcance de validación técnica del proyecto:

</div>

### 🎯 ODS Principal

- **ODS 15: Vida de Ecosistemas Terrestres**
  - **Meta 15.3 (Degradación de tierras):** Contribuir a la prevención de la degradación de los suelos agrícolas mediante una herramienta de evaluación *in situ* de textura, pH, humedad y salinidad (CE).
  - **Indicador 15.3.1:** Registro y caracterización de indicadores de salinidad (Conductividad Eléctrica), acidez (pH) y clase textural en parcelas de prueba para identificar condiciones de deterioro del suelo.
  - **Fundamentación:** Dado que más de 8 millones de hectáreas en el Perú sufren erosión severa y el 40% de los valles costeros se ven afectados por salinización (9), el aporte central del prototipo es servir como un instrumento accesible para diagnosticar el estado físico y químico del suelo en campo, brindando bases técnicas para evitar el uso inadecuado de la tierra y frenar la pérdida de fertilidad de los agroecosistemas (4, 6, 7).

### 🔗 ODS Secundarios

- **ODS 2: Hambre Cero**
  - **Meta 2.4:** Asegurar la sostenibilidad de los sistemas de producción de alimentos y aplicar prácticas agrícolas resilientes que aumenten la productividad y la producción, contribuyan al mantenimiento de los ecosistemas y mejoren progresivamente la calidad de la tierra y del suelo.
  - **Indicador 2.4.1:** Proporción de la superficie agrícola en que se practica una agricultura productiva y sostenible (respaldada mediante la evaluación previa de aptitud del suelo según su clase textural, pH, temperatura y CE).
  - **Fundamentación:** Al conocer la clasificación textural del suelo y sus parámetros de pH y salinidad (4, 5), el pequeño y mediano productor puede seleccionar el cultivo más compatible con las condiciones reales de su parcela, evitando pérdidas por incompatibilidad agronómica y aprovechando de manera sostenible las tierras agrícolas escasas (1, 4, 9).

- **ODS 9: Industria, Innovación e Infraestructura**
  - **Meta 9.5:** Aumentar la investigación científica y mejorar la capacidad tecnológica de los sectores industriales de todos los países, en particular los países en desarrollo, fomentando la innovación.
  - **Indicador 9.5.1:** Gastos en investigación y desarrollo en proporción al PIB y número de investigadores (enmarcado aquí en el desarrollo y validación de un prototipo de sistema embebido aplicado al diagnóstico agrícola).
  - **Fundamentación:** Frente a las limitaciones de los análisis de laboratorio tradicionales —lentos, costosos y dependientes de personal especializado (1, 2, 3)—, el proyecto propone una solución tecnológica basada en sensores y clasificación de textura que acerca el diagnóstico técnico a contextos con recursos limitados (4, 8).

---

## 3. Enfoque del Proyecto y Propuesta de Valor

<div align="justify">

El proyecto consiste en un **sistema embebido portátil** para la clasificación textural de suelos y recomendación de cultivos aptos sin recurrir a análisis de laboratorio tradicionales o costosos (2, 3), complementado con datos geoespaciales de **OpenLandMap** consultados mediante API.

1. **Adquisición de datos en tiempo real:** El dispositivo mide *in situ* **humedad, temperatura, pH y conductividad eléctrica (CE)** de la muestra de suelo, y consulta vía API los datos de referencia geoespacial de **OpenLandMap** para la ubicación de la parcela (2, 3).
2. **Clasificación textural bajo el criterio USDA:** A partir de las lecturas obtenidas y la información de referencia —que en OpenLandMap se estructura bajo las clases texturales del **sistema USDA** derivadas de las fracciones de arena, limo y arcilla—, el sistema infiere el comportamiento de retención hídrica y ubica la muestra dentro de las **12 categorías del Triángulo Textural del USDA** (ej. *franco, arcillo-arenoso o arcillo-limoso*) (2, 3, 8).
3. **Recomendación de cultivos aptos:** Finalmente, cruza la textura estimada con los valores medidos de temperatura, pH y CE para identificar y sugerir qué cultivos son aptos para las condiciones reales de ese suelo (4).

</div>

---

## 4. Beneficios Clave

| Pilar de Impacto | Descripción del Beneficio |
| :--- | :--- |
| 💰 **Ahorro y Eficiencia** | Reduce costos frente a análisis tradicionales de laboratorio y evita pérdidas económicas derivadas de establecer cultivos incompatibles con el suelo (1, 7). |
| ⚡ **Decisiones In Situ** | Proporciona orientación inmediata sobre qué cultivos sembrar según la textura, pH y CE de la parcela (4, 5). |
| 🌍 **Conservación del Suelo** | Facilita la identificación temprana de suelos salinos o con baja aptitud agrícola, apoyando la prevención de la degradación de tierras (6, 7, 9). |
| 🤝 **Democratización Tecnológica** | Acerca herramientas de diagnóstico agrícola a pequeños y medianos productores rurales con recursos limitados (1, 4). |

---

## 📚 Referencias Bibliográficas

1.	López-González, F. J., Ponce-García, O. C., Trejo-Téllez, L. I., Mendoza-Araujo, S., & Navarrete-Saldaña, E. S. (2026). Del campo al laboratorio: La calidad en los análisis de suelos. Voces del Suelo, Agricultura y Medioambiente, 4(2), 16-26. https://doi.org/10.28940/vocesdelsuelo.v4i2.2836
2.	Martínez-Ríos, J. J., & Monger, H. C. (2002). SOIL CLASSIFICATION IN ARID LANDS WITH THEMATIC MAPPER DATA. https://jornada.nmsu.edu/files/bibliography/JRN00368.pdf
3.	B, E. J. O. (1995). Características físico-químicas del suelo y su incidencia en la absorción de nutrimentos, con énfasis en el cultivo de la palma de aceite. Palmas, 16(1), 31-39. https://publicaciones.fedepalma.org/index.php/palmas/article/view/461
4.	Jahnsen Cisneros, M. (2014). Impacto de la represa Gallito Ciego en la pérdida de tierras de cultivo por salinización en la Cuenca Baja del río Jequetepeque 1980-2003. http://hdl.handle.net/20.500.12404/5125
5.	Navarro Bravo, A., Figueroa Sandoval, B., Martínez Menes, M., González Cossio, F., & Osuna Ceja, E. S. (2008). Indicadores físicos del suelo bajo labranza de conservación y su relación con el rendimiento de tres cultivos. Agricultura técnica en México, 34(2), 151-158. http://www.scielo.org.mx/scielo.php?script=sci_abstract&pid=S0568-25172008000200002&lng=es&nrm=iso&tlng=es
6.	Villarroel, J. S., Espinoza, H. A., Hinojoza, J. L. T., Diaz, L. F. B., Magallanes, J. L. M., & Pasache, J. L. D. (2026). Determinantes fisicoquímicos del suelo y su influencia en la productividad de Ipomoea batatas L. en valles costeros áridos de Perú. Alfa Revista de Investigación en Ciencias Agronómicas y Veterinarias, 10(29), 1-11. https://doi.org/10.33996/revistaalfa.v10i29.478
7.	Puma Chuquichampi, J., & Teran Corredor, I. E. (2022). La importancia de la clasificación de suelos tropicales por la metodología MCT en contraste con las recomendaciones AASHTO para el proyecto vial Carretera Pe—5N DV Cabo Leveau departamento de San Martin. https://repositorio.usil.edu.pe/entities/publication/fc9f3a18-2cc8-49a4-96d7-2c3bca74eb0c
8.	Suelo. (s. f.). Recuperado 22 de septiembre de 2026, de https://www.midagri.gob.pe/portal/43-sector-agrario/suelo
  

----------

📸 **Fotografía del equipo**

---

<div align="center">

<img src="https://github.com/user-attachments/assets/d0f410cb-fa5e-440f-b7fd-258a61b206a9" alt="Fotografía del equipo" width="75%" />

</div>

## Integrantes

| Foto | Integrante | Rol | Intereses |
| :---: | :--- | :--- | :--- |
| <img width="240" height="288" alt="Johan Daymar Chara Franco" src="https://github.com/user-attachments/assets/8b6c3a0d-53a3-425d-bdbc-62a40b1849c4" /> | Johan Daymar Chara Franco | Líder de equipo | Innovación social, análisis de datos y estructuración de información. |
| <img width="240" height="288" alt="Wilmer Sebastian Herrera Neira" src="<img width="2016" height="2134" alt="Wilmer" src="https://github.com/user-attachments/assets/a1c82501-1c6f-49fa-8c64-b0f217ff1232" />" /> | Wilmer Sebastian Herrera Neira | Diseñador frontend | Diseño, programación. |
| <img width="240" height="288" alt="Alessandra Nicol Palomino Lima" src="<img width="1111" height="1416" alt="Alessandra" src="https://github.com/user-attachments/assets/a76a25ee-e6b6-46ec-a82b-eff05715a9eb" />" /> | Alessandra Nicol Palomino Lima | Documentación | Redacción técnica. |
| <img width="240" height="288" alt="José Luis Cepida Castellanes" src="<img width="1111" height="1416" alt="José Luis" src="https://github.com/user-attachments/assets/3a7ad926-dd3b-433c-b485-e121286c59c6" />" /> | José Luis Cepida Castellanes | Responsable de investigación | Química, Física, Biología y Cálculo. |
| <img width="240" height="288" alt="José Junior Bances Panaque" src="<img width="1111" height="1415" alt="Bances" src="https://github.com/user-attachments/assets/a8d5379d-7ce1-4893-b123-a5f0ed67a84d" />" /> | José Junior Bances Panaque | Programador | Programación, análisis de datos, simulación. |

## 📌 Resumen Final

<div align="justify">

Este documento reúne el perfil de cada integrante del **Equipo 07** de la Universidad Peruana Cayetano Heredia, la problemática identificada en la evaluación de suelos agrícolas del país y la orientación de nuestro proyecto hacia los **Objetivos de Desarrollo Sostenible (ODS 15, ODS 2 y ODS 9)** durante el curso **Fundamentos de Diseño (2026-2)**.

A través de la integración interdisciplinaria entre **Ingeniería Ambiental**, **Ingeniería Informática** e **Ingeniería Industrial**, buscamos aportar una solución tecnológica accesible para estimar la clase textural del suelo bajo el criterio **USDA** —con apoyo de parámetros medidos en campo y datos georreferenciados de **OpenLandMap**— y orientar la recomendación de cultivos aptos de manera responsable y sostenible.

</div>
