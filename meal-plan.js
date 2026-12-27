const MP_LANG_INDEX = { fi: 0, en: 1, sv: 2 };
const MP_DAY_KEYS = ["Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai", "Lauantai", "Sunnuntai"];
const MP_SLOTS = ["breakfast", "lunch", "snack", "dinner"];
const MP_CATEGORIES = ["protein", "produce", "carbs", "fats", "extras"];

const MP_TEXT = {
    fi: {
        slots: { breakfast: "Aamiainen", lunch: "Lounas", snack: "Välipala", dinner: "Päivällinen" },
        categories: {
            protein: "Proteiininlähteet",
            produce: "Kasvikset, marjat ja hedelmät",
            carbs: "Hiilihydraatinlähteet",
            fats: "Rasvat, pähkinät ja siemenet",
            extras: "Muut ainesosat"
        },
        units: { g: "g", ml: "ml", pcs: "kpl" }
    },
    en: {
        slots: { breakfast: "Breakfast", lunch: "Lunch", snack: "Snack", dinner: "Dinner" },
        categories: {
            protein: "Protein sources",
            produce: "Vegetables, berries and fruit",
            carbs: "Carbohydrate sources",
            fats: "Fats, nuts and seeds",
            extras: "Other ingredients"
        },
        units: { g: "g", ml: "ml", pcs: "pcs" }
    },
    sv: {
        slots: { breakfast: "Frukost", lunch: "Lunch", snack: "Mellanmål", dinner: "Middag" },
        categories: {
            protein: "Proteinkällor",
            produce: "Grönsaker, bär och frukt",
            carbs: "Kolhydratkällor",
            fats: "Fetter, nötter och frön",
            extras: "Övriga ingredienser"
        },
        units: { g: "g", ml: "ml", pcs: "st" }
    }
};

const MP_INGREDIENTS = {
    oats: { c: "carbs", n: ["kaura", "oats", "havre"] },
    quinoa: { c: "carbs", n: ["kvinoa", "quinoa", "quinoa"] },
    rye_bread: { c: "carbs", n: ["ruisleipä", "rye bread", "rågbröd"] },
    brown_rice: { c: "carbs", n: ["täysjyväriisi", "brown rice", "fullkornsris"] },
    lentils: { c: "protein", n: ["linssit", "lentils", "linser"] },
    white_beans: { c: "protein", n: ["valkopavut", "white beans", "vita bönor"] },
    chickpeas: { c: "protein", n: ["kikherneet", "chickpeas", "kikärtor"] },
    chicken: { c: "protein", n: ["broilerifilee", "chicken fillet", "kycklingfilé"] },
    turkey: { c: "protein", n: ["kalkkunafilee", "turkey fillet", "kalkonfilé"] },
    beef: { c: "protein", n: ["naudanliha", "beef", "nötkött"] },
    salmon: { c: "protein", n: ["lohi", "salmon", "lax"] },
    mackerel: { c: "protein", n: ["makrilli", "mackerel", "makrill"] },
    tuna: { c: "protein", n: ["tonnikala", "tuna", "tonfisk"] },
    shrimp: { c: "protein", n: ["katkaravut", "shrimp", "räkor"] },
    eggs: { c: "protein", n: ["kananmunat", "eggs", "ägg"] },
    greek_yogurt: { c: "protein", n: ["kreikkalainen jogurtti", "Greek yogurt", "grekisk yoghurt"] },
    cottage_cheese: { c: "protein", n: ["raejuusto", "cottage cheese", "keso"] },
    cheese: { c: "protein", n: ["juusto", "cheese", "ost"] },
    feta: { c: "protein", n: ["feta", "feta", "fetaost"] },
    whey: { c: "protein", n: ["heraproteiini", "whey protein", "vassleprotein"] },
    soy_protein: { c: "protein", n: ["soijaproteiini", "soy protein", "sojaprotein"] },
    soy_yogurt: { c: "protein", n: ["soijajogurtti", "soy yogurt", "sojayoghurt"] },
    soy_milk: { c: "protein", n: ["soijamaito", "soy milk", "sojamjölk"] },
    milk: { c: "protein", n: ["maito", "milk", "mjölk"] },
    tofu: { c: "protein", n: ["tofu", "tofu", "tofu"] },
    silken_tofu: { c: "protein", n: ["silken tofu", "silken tofu", "silkestofu"] },
    tempeh: { c: "protein", n: ["tempeh", "tempeh", "tempeh"] },
    hummus: { c: "protein", n: ["hummus", "hummus", "hummus"] },
    berries: { c: "produce", n: ["marjat", "berries", "bär"] },
    apple: { c: "produce", r: "carbs", n: ["omena", "apple", "äpple"] },
    spinach: { c: "produce", n: ["pinaatti", "spinach", "spenat"] },
    kale: { c: "produce", n: ["lehtikaali", "kale", "grönkål"] },
    broccoli: { c: "produce", n: ["parsakaali", "broccoli", "broccoli"] },
    broccoli_sprouts: { c: "produce", n: ["parsakaalin idut", "broccoli sprouts", "broccoligroddar"] },
    leafy_greens: { c: "produce", n: ["lehtivihannekset", "leafy greens", "bladgrönsaker"] },
    mixed_vegetables: { c: "produce", n: ["sekavihannekset", "mixed vegetables", "blandade grönsaker"] },
    carrots: { c: "produce", n: ["porkkanat", "carrots", "morötter"] },
    cucumber: { c: "produce", n: ["kurkku", "cucumber", "gurka"] },
    tomato: { c: "produce", n: ["tomaatti", "tomato", "tomat"] },
    cauliflower: { c: "produce", n: ["kukkakaali", "cauliflower", "blomkål"] },
    green_beans: { c: "produce", n: ["vihreät pavut", "green beans", "gröna bönor"] },
    root_vegetables: { c: "produce", r: "carbs", n: ["juurekset", "root vegetables", "rotfrukter"] },
    sweet_potato: { c: "produce", r: "carbs", n: ["bataatti", "sweet potato", "sötpotatis"] },
    avocado: { c: "fats", n: ["avokado", "avocado", "avokado"] },
    walnuts: { c: "fats", n: ["saksanpähkinät", "walnuts", "valnötter"] },
    almonds: { c: "fats", n: ["mantelit", "almonds", "mandlar"] },
    nuts: { c: "fats", n: ["pähkinät", "nuts", "nötter"] },
    chia: { c: "fats", n: ["chiansiemenet", "chia seeds", "chiafrön"] },
    olive_oil: { c: "fats", n: ["ekstra-neitsytoliiviöljy", "extra virgin olive oil", "extra jungfruolivolja"] },
    sesame_oil: { c: "fats", n: ["seesamiöljy", "sesame oil", "sesamolja"] },
    coconut_milk: { c: "fats", n: ["kookosmaito", "coconut milk", "kokosmjölk"] },
    peanut_butter: { c: "fats", n: ["maapähkinävoi", "peanut butter", "jordnötssmör"] },
    tahini: { c: "fats", n: ["tahini", "tahini", "tahini"] },
    nutritional_yeast: { c: "extras", n: ["ravintohiivahiutaleet", "nutritional yeast", "näringsjäst"] },
    cinnamon: { c: "extras", n: ["kaneli", "cinnamon", "kanel"] }
};

const MP_MEALS = {
    oat_berry_whey: { n: ["Kaurapuuro marjoilla ja heraproteiinilla", "Berry oat bowl with whey protein", "Bärgröt med vassleprotein"], i: [["oats", 60, "g"], ["berries", 120, "g"], ["whey", 30, "g"], ["walnuts", 15, "g"]] },
    oat_berry_soy: { n: ["Kaurapuuro marjoilla ja soijaproteiinilla", "Berry oat bowl with soy protein", "Bärgröt med sojaprotein"], i: [["oats", 60, "g"], ["berries", 120, "g"], ["soy_protein", 30, "g"], ["walnuts", 15, "g"]] },
    egg_rye_avocado: { n: ["Munaa, ruisleipää ja avokadoa", "Eggs, rye bread and avocado", "Ägg, rågbröd och avokado"], i: [["eggs", 2, "pcs"], ["rye_bread", 60, "g"], ["avocado", 60, "g"], ["tomato", 100, "g"]] },
    egg_avocado: { n: ["Muna-avokadoaamiainen", "Egg and avocado breakfast", "Ägg- och avokadofrukost"], i: [["eggs", 2, "pcs"], ["avocado", 80, "g"], ["spinach", 60, "g"], ["olive_oil", 5, "ml"]] },
    yogurt_berry_bowl: { n: ["Jogurtti-marjakulho", "Yogurt and berry bowl", "Yoghurt- och bärskål"], i: [["greek_yogurt", 200, "g"], ["berries", 80, "g"], ["walnuts", 15, "g"]] },
    soy_yogurt_bowl: { n: ["Soijajogurtti-marjakulho", "Soy yogurt and berry bowl", "Sojayoghurt- och bärskål"], i: [["soy_yogurt", 250, "g"], ["berries", 100, "g"], ["oats", 40, "g"], ["chia", 10, "g"]] },
    tofu_scramble: { n: ["Tofukokkeli ja pinaattia", "Tofu scramble with spinach", "Tofuröra med spenat"], i: [["tofu", 150, "g"], ["spinach", 80, "g"], ["olive_oil", 10, "ml"], ["nutritional_yeast", 10, "g"]] },
    chia_pudding_dairy: { n: ["Chia-vanukas marjoilla", "Chia pudding with berries", "Chiapudding med bär"], i: [["chia", 25, "g"], ["milk", 200, "ml"], ["berries", 100, "g"], ["oats", 30, "g"]] },
    chia_pudding_plant: { n: ["Kasvipohjainen chia-vanukas", "Plant-based chia pudding", "Växtbaserad chiapudding"], i: [["chia", 25, "g"], ["soy_milk", 250, "ml"], ["berries", 100, "g"], ["oats", 30, "g"]] },
    cottage_rye_bowl: { n: ["Raejuustoa, ruisleipää ja kurkkua", "Cottage cheese, rye bread and cucumber", "Keso, rågbröd och gurka"], i: [["cottage_cheese", 200, "g"], ["rye_bread", 60, "g"], ["cucumber", 100, "g"]] },

    chicken_quinoa_salad: { n: ["Kana-kvinoasalaatti", "Chicken quinoa salad", "Kyckling- och quinoasallad"], i: [["chicken", 140, "g"], ["quinoa", 180, "g"], ["broccoli", 150, "g"], ["olive_oil", 10, "ml"]] },
    salmon_broccoli_bowl: { n: ["Lohi-parsakaalikulho", "Salmon and broccoli bowl", "Lax- och broccoliskål"], i: [["salmon", 150, "g"], ["broccoli", 200, "g"], ["quinoa", 120, "g"], ["olive_oil", 10, "ml"]] },
    turkey_vegetable_soup: { n: ["Kalkkuna-linssikeitto", "Turkey and lentil soup", "Kalkon- och linssoppa"], i: [["turkey", 140, "g"], ["lentils", 120, "g"], ["mixed_vegetables", 250, "g"], ["olive_oil", 5, "ml"]] },
    tuna_bean_salad: { n: ["Tonnikala-papusalaatti", "Tuna and bean salad", "Tonfisk- och bönsallad"], i: [["tuna", 120, "g"], ["white_beans", 180, "g"], ["mixed_vegetables", 200, "g"], ["olive_oil", 10, "ml"]] },
    shrimp_stirfry: { n: ["Katkarapu-kasviswokki", "Shrimp and vegetable stir-fry", "Räk- och grönsakswok"], i: [["shrimp", 150, "g"], ["mixed_vegetables", 250, "g"], ["brown_rice", 150, "g"], ["sesame_oil", 10, "ml"]] },
    egg_vegetable_bowl: { n: ["Muna-kasviskulho fetalla", "Egg and vegetable bowl with feta", "Ägg- och grönsaksskål med feta"], i: [["eggs", 2, "pcs"], ["avocado", 80, "g"], ["mixed_vegetables", 200, "g"], ["feta", 40, "g"]] },
    lentil_kale_soup: { n: ["Linssi-lehtikaalikeitto", "Lentil and kale soup", "Lins- och grönkålssoppa"], i: [["lentils", 200, "g"], ["kale", 150, "g"], ["carrots", 100, "g"], ["olive_oil", 10, "ml"]] },
    tofu_vegetable_wok: { n: ["Tofu-kasviswokki", "Tofu and vegetable stir-fry", "Tofu- och grönsakswok"], i: [["tofu", 180, "g"], ["mixed_vegetables", 250, "g"], ["brown_rice", 120, "g"], ["sesame_oil", 10, "ml"]] },
    chickpea_quinoa_salad: { n: ["Kikherne-kvinoasalaatti", "Chickpea and quinoa salad", "Kikärts- och quinoasallad"], i: [["chickpeas", 180, "g"], ["quinoa", 150, "g"], ["mixed_vegetables", 200, "g"], ["olive_oil", 10, "ml"]] },

    yogurt_berries: { n: ["Jogurttia, marjoja ja pähkinöitä", "Yogurt, berries and nuts", "Yoghurt, bär och nötter"], i: [["greek_yogurt", 170, "g"], ["berries", 80, "g"], ["walnuts", 15, "g"]] },
    egg_carrots: { n: ["Kananmunaa ja porkkanaa", "Egg and carrots", "Ägg och morötter"], i: [["eggs", 2, "pcs"], ["carrots", 100, "g"]] },
    cottage_cucumber: { n: ["Raejuustoa ja kurkkua", "Cottage cheese and cucumber", "Keso och gurka"], i: [["cottage_cheese", 150, "g"], ["cucumber", 120, "g"], ["olive_oil", 5, "ml"]] },
    protein_smoothie: { n: ["Marja-proteiinismoothie", "Berry protein smoothie", "Bär- och proteinsmoothie"], i: [["whey", 30, "g"], ["berries", 120, "g"], ["spinach", 50, "g"], ["milk", 200, "ml"]] },
    nuts_cheese: { n: ["Pähkinöitä, juustoa ja kurkkua", "Nuts, cheese and cucumber", "Nötter, ost och gurka"], i: [["nuts", 30, "g"], ["cheese", 40, "g"], ["cucumber", 100, "g"]] },
    hummus_vegetables: { n: ["Hummus ja kasvikset", "Hummus and vegetables", "Hummus och grönsaker"], i: [["hummus", 80, "g"], ["mixed_vegetables", 150, "g"], ["olive_oil", 5, "ml"]] },
    soy_yogurt_berries: { n: ["Soijajogurttia ja marjoja", "Soy yogurt and berries", "Sojayoghurt och bär"], i: [["soy_yogurt", 200, "g"], ["berries", 100, "g"], ["almonds", 20, "g"]] },
    tofu_smoothie: { n: ["Tofu-marjasmoothie", "Tofu and berry smoothie", "Tofu- och bärsmoothie"], i: [["silken_tofu", 150, "g"], ["berries", 120, "g"], ["soy_milk", 200, "ml"], ["peanut_butter", 15, "g"]] },
    nuts_fruit: { n: ["Pähkinöitä ja omenaa", "Nuts and apple", "Nötter och äpple"], i: [["nuts", 30, "g"], ["apple", 100, "g"], ["cinnamon", 2, "g"]] },

    chicken_vegetable_stew: { n: ["Kana-juurespata", "Chicken and root vegetable stew", "Kyckling- och rotfruktsgryta"], i: [["chicken", 160, "g"], ["root_vegetables", 250, "g"], ["mixed_vegetables", 150, "g"], ["olive_oil", 10, "ml"]] },
    baked_salmon_rootveg: { n: ["Uunilohi ja juurekset", "Oven-baked salmon and root vegetables", "Ugnsbakad lax med rotfrukter"], i: [["salmon", 170, "g"], ["root_vegetables", 250, "g"], ["broccoli", 150, "g"], ["olive_oil", 10, "ml"]] },
    turkey_sweetpotato: { n: ["Kalkkunaa, bataattia ja vihreitä papuja", "Turkey, sweet potato and green beans", "Kalkon, sötpotatis och gröna bönor"], i: [["turkey", 160, "g"], ["sweet_potato", 250, "g"], ["green_beans", 150, "g"], ["olive_oil", 10, "ml"]] },
    beef_stirfry: { n: ["Naudanliha-kasviswokki", "Beef and vegetable stir-fry", "Nötkötts- och grönsakswok"], i: [["beef", 150, "g"], ["mixed_vegetables", 250, "g"], ["brown_rice", 150, "g"], ["sesame_oil", 10, "ml"]] },
    mackerel_cauliflower: { n: ["Makrillia, kukkakaalia ja pinaattia", "Mackerel, cauliflower and spinach", "Makrill, blomkål och spenat"], i: [["mackerel", 150, "g"], ["cauliflower", 250, "g"], ["spinach", 100, "g"], ["olive_oil", 10, "ml"]] },
    tuna_whitebean_dinner: { n: ["Tonnikalaa ja valkopapuja", "Tuna and white beans", "Tonfisk och vita bönor"], i: [["tuna", 130, "g"], ["white_beans", 200, "g"], ["mixed_vegetables", 200, "g"], ["olive_oil", 10, "ml"]] },
    lentil_vegetable_stew: { n: ["Linssi-juurespata", "Lentil and root vegetable stew", "Lins- och rotfruktsgryta"], i: [["lentils", 220, "g"], ["root_vegetables", 250, "g"], ["kale", 120, "g"], ["olive_oil", 10, "ml"]] },
    chickpea_curry: { n: ["Kikhernecurry ja riisiä", "Chickpea curry with rice", "Kikärtscurry med ris"], i: [["chickpeas", 200, "g"], ["coconut_milk", 150, "ml"], ["mixed_vegetables", 250, "g"], ["brown_rice", 150, "g"]] },
    tempeh_vegetable_bowl: { n: ["Tempeh-kasviskulho tahinilla", "Tempeh and vegetable bowl with tahini", "Tempeh- och grönsaksskål med tahini"], i: [["tempeh", 150, "g"], ["mixed_vegetables", 250, "g"], ["quinoa", 120, "g"], ["tahini", 20, "g"]] }
};

const MP_ROTATIONS = {
    omnivore: {
        breakfast: ["oat_berry_whey", "egg_rye_avocado", "yogurt_berry_bowl", "cottage_rye_bowl"],
        lunch: ["chicken_quinoa_salad", "salmon_broccoli_bowl", "turkey_vegetable_soup"],
        snack: ["yogurt_berries", "egg_carrots", "cottage_cucumber", "protein_smoothie", "nuts_cheese"],
        dinner: ["chicken_vegetable_stew", "baked_salmon_rootveg", "turkey_sweetpotato", "beef_stirfry"]
    },
    pesco: {
        breakfast: ["oat_berry_whey", "egg_rye_avocado", "yogurt_berry_bowl", "chia_pudding_dairy"],
        lunch: ["salmon_broccoli_bowl", "tuna_bean_salad", "shrimp_stirfry", "egg_vegetable_bowl"],
        snack: ["yogurt_berries", "egg_carrots", "cottage_cucumber", "protein_smoothie", "nuts_cheese"],
        dinner: ["baked_salmon_rootveg", "mackerel_cauliflower", "tuna_whitebean_dinner", "shrimp_stirfry"]
    },
    lowcarb: {
        breakfast: ["egg_avocado", "yogurt_berry_bowl", "tofu_scramble", "chia_pudding_dairy"],
        lunch: ["chicken_quinoa_salad", "salmon_broccoli_bowl", "turkey_vegetable_soup", "egg_vegetable_bowl", "tofu_vegetable_wok"],
        snack: ["yogurt_berries", "egg_carrots", "cottage_cucumber", "nuts_cheese"],
        dinner: ["chicken_vegetable_stew", "baked_salmon_rootveg", "beef_stirfry", "mackerel_cauliflower", "tofu_vegetable_wok", "tempeh_vegetable_bowl"]
    },
    plantbased: {
        breakfast: ["oat_berry_soy", "soy_yogurt_bowl", "tofu_scramble", "chia_pudding_plant"],
        lunch: ["lentil_kale_soup", "tofu_vegetable_wok", "chickpea_quinoa_salad"],
        snack: ["hummus_vegetables", "soy_yogurt_berries", "tofu_smoothie", "nuts_fruit"],
        dinner: ["tofu_vegetable_wok", "lentil_vegetable_stew", "chickpea_curry", "tempeh_vegetable_bowl"]
    }
};

const MP_GOAL_RULES = {
    longevity: {
        offset: 0,
        carbs: 1,
        fats: 1,
        produce: 1.15,
        additions: [
            { slot: "lunch", ingredient: "broccoli_sprouts", amount: 30, unit: "g" },
            { slot: "snack", ingredient: "berries", amount: 80, unit: "g" }
        ]
    },
    muscle: {
        offset: 1,
        carbs: 1.05,
        fats: 0.9,
        produce: 1,
        additions: [
            {
                slot: "dinner",
                ingredient: { omnivore: "chicken", pesco: "salmon", lowcarb: "chicken", plantbased: "tofu" },
                amount: 100,
                unit: "g"
            }
        ]
    },
    metabolic: {
        offset: 2,
        carbs: 0.72,
        fats: 1.05,
        produce: 1.2,
        additions: [
            { slot: "lunch", ingredient: "leafy_greens", amount: 80, unit: "g" }
        ]
    }
};

function mpClamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function mpRoundPortion(amount, unit) {
    if (unit === "pcs") return Math.max(0.5, Math.round(amount * 2) / 2);
    if (amount >= 100) return Math.round(amount / 10) * 10;
    if (amount >= 20) return Math.round(amount / 5) * 5;
    return Math.max(1, Math.round(amount));
}

function mpRoundShopping(amount, unit) {
    if (unit === "pcs") return Math.max(1, Math.ceil(amount));
    const step = amount >= 500 ? 50 : amount >= 100 ? 10 : 5;
    return Math.max(step, Math.ceil(amount / step) * step);
}

function mpFormatNumber(value, lang) {
    const formatted = Number.isInteger(value) ? String(value) : value.toFixed(1);
    return lang === "en" ? formatted : formatted.replace(".", ",");
}

function mpQuantity(amount, unit, lang, shopping) {
    const rounded = shopping ? mpRoundShopping(amount, unit) : mpRoundPortion(amount, unit);
    return `${mpFormatNumber(rounded, lang)} ${MP_TEXT[lang].units[unit]}`;
}

function buildPersonalMealPlan(macros, lang, translate) {
    const safeLang = MP_LANG_INDEX[lang] === undefined ? "fi" : lang;
    const langIndex = MP_LANG_INDEX[safeLang];
    const diet = MP_ROTATIONS[macros.diet] ? macros.diet : "omnivore";
    const goal = MP_GOAL_RULES[macros.goal] ? macros.goal : "longevity";
    const rules = MP_GOAL_RULES[goal];
    const calorieScale = mpClamp((Number(macros.calories) || 2200) / 2200, 0.5, 3);
    const proteinScale = mpClamp((Number(macros.protein) || 120) / 120, 0.5, 3);
    const totals = new Map();

    function scaleFor(ingredient) {
        const role = ingredient.r || ingredient.c;
        if (role === "protein") return proteinScale;
        if (role === "carbs") return calorieScale * rules.carbs;
        if (role === "fats") return calorieScale * rules.fats;
        if (role === "produce") return calorieScale * rules.produce;
        return calorieScale;
    }

    function addIngredient(meal, id, amount, unit) {
        const ingredient = MP_INGREDIENTS[id];
        if (!ingredient) throw new Error(`Unknown ingredient: ${id}`);
        const scaledAmount = amount * scaleFor(ingredient);
        const existing = meal.ingredients.find(item => item.id === id && item.unit === unit);
        if (existing) {
            existing.rawAmount += scaledAmount;
            existing.quantity = mpQuantity(existing.rawAmount, unit, safeLang, false);
        } else {
            meal.ingredients.push({
                id,
                unit,
                rawAmount: scaledAmount,
                name: ingredient.n[langIndex],
                quantity: mpQuantity(scaledAmount, unit, safeLang, false)
            });
        }
        const key = `${id}|${unit}`;
        const total = totals.get(key) || { id, unit, amount: 0 };
        total.amount += scaledAmount;
        totals.set(key, total);
    }

    const days = MP_DAY_KEYS.map((dayKey, dayIndex) => {
        const meals = MP_SLOTS.map(slot => {
            const options = MP_ROTATIONS[diet][slot];
            const mealId = options[(dayIndex + rules.offset) % options.length];
            const meal = MP_MEALS[mealId];
            if (!meal) throw new Error(`Unknown meal: ${mealId}`);
            const renderedMeal = {
                slot: MP_TEXT[safeLang].slots[slot],
                name: meal.n[langIndex],
                ingredients: []
            };
            meal.i.forEach(([id, amount, unit]) => addIngredient(renderedMeal, id, amount, unit));
            return renderedMeal;
        });

        rules.additions.forEach(addition => {
            const meal = meals[MP_SLOTS.indexOf(addition.slot)];
            const ingredientId = typeof addition.ingredient === "string" ? addition.ingredient : addition.ingredient[diet];
            addIngredient(meal, ingredientId, addition.amount, addition.unit);
        });

        return {
            day: translate(`day_${dayKey}`) || dayKey,
            meals: meals.map(meal => ({
                slot: meal.slot,
                name: meal.name,
                ingredients: meal.ingredients.map(item => ({ name: item.name, quantity: item.quantity }))
            }))
        };
    });

    const groups = MP_CATEGORIES.map(category => {
        const items = Array.from(totals.values())
            .filter(total => MP_INGREDIENTS[total.id].c === category)
            .map(total => ({
                name: MP_INGREDIENTS[total.id].n[langIndex],
                quantity: mpQuantity(total.amount, total.unit, safeLang, true)
            }))
            .sort((a, b) => a.name.localeCompare(b.name, safeLang));
        return { category: MP_TEXT[safeLang].categories[category], items };
    }).filter(group => group.items.length > 0);

    const shoppingText = groups.map(group =>
        `${group.category}\n${group.items.map(item => `- ${item.quantity} ${item.name}`).join("\n")}`
    ).join("\n\n");

    return { days, groups, shoppingText };
}
