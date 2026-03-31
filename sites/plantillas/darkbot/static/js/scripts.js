// Variables globales
let productDatabase = {}, allProducts = [], productDetails = {}, negocioInfo = {}, categorias = {};
let cart = [], completedOrders = [], currentProduct = null, currentEditingItemId = null;
let metodosPago = [], metodoPagoSeleccionado = null;
const CUSTOMER_PROFILE_STORAGE_KEY = 'darkbot_customer_profile';
const CART_STORAGE_KEY = 'darkbot_cart';
const COMPLETED_ORDERS_STORAGE_KEY = 'darkbot_completed_orders';
const HARD_REFRESH_INTERVAL_MS = 5 * 60 * 1000; // 5 minutos
const DARKBOT_KNOWLEDGE_BASE = [
    {
        keywords: ['como pedir', 'cómo pedir', 'como hago mi pedido', 'cómo hago mi pedido', 'pedido'],
        response: 'Para pedir: busca un producto, abre su detalle, elige cantidad, agrégalo al carrito y luego envía el pedido.',
        action: 'tutorial'
    },
    {
        keywords: ['rapido', 'rápido', 'algo rapido', 'algo rápido'],
        response: 'Si quieres pedir rápido, empieza por combos o hamburguesas.',
        action: 'search',
        searchTerm: 'combo'
    },
    {
        keywords: ['hamburguesa', 'hamburguesas'],
        response: 'Te mostraré hamburguesas para que abras una y la agregues al carrito.',
        action: 'search',
        searchTerm: 'hamburguesa'
    },
    {
        keywords: ['bebida', 'bebidas'],
        response: 'Te muestro bebidas para complementar tu pedido.',
        action: 'search',
        searchTerm: 'bebida'
    },
    {
        keywords: ['combo', 'combos', 'promo', 'promocion', 'promoción'],
        response: 'Te muestro combos para pedir más rápido.',
        action: 'search',
        searchTerm: 'combo'
    },
    {
        keywords: ['carrito', 'terminar pedido', 'finalizar pedido', 'pagar'],
        response: 'Si ya elegiste productos, abre el carrito, revisa cantidades, completa tus datos y envía tu pedido.',
        action: 'cart'
    },
    {
        keywords: ['agregar al carrito', 'añadir al carrito'],
        response: 'Dentro del detalle del producto presiona el botón del carrito para agregarlo.'
    }
];
let darkbotTutorialSteps = [];
let darkbotTutorialStepIndex = -1;
let darkbotGreetingShown = false;
let darkbotTypingTimeout = null;

// Variables para animación de typing en search
let typingInterval = null;
let currentTypingText = '';
let currentTypingIndex = 0;
let isUserTyping = false;
let typingProducts = [];
let isPageVisible = true;
let typingAnimationEnabled = true;

// Utilidades
function formatPrice(price) {
    if (typeof price === 'string' && price.includes('.') && !price.includes(',')) {
        // Si ya viene formateado como "25.000", solo agregar " Gs"
        return price + ' Gs';
    }
    const numPrice = parseInt(price) || 0;
    return numPrice.toLocaleString('de-DE') + ' Gs';
}

function parsePrice(price) {
    if (typeof price === 'number') return price;
    if (!price) return 0;
    
    let cleanPrice = price.toString().trim()
        .replace(/\s*Gs\s*/gi, '')
        .replace(/[^\d.,]/g, '');
    
    // Si tiene formato paraguayo con puntos como separadores de miles (ej: "25.000")
    if (cleanPrice.includes('.') && !cleanPrice.includes(',')) {
        const parts = cleanPrice.split('.');
        if (parts.length > 1 && parts[parts.length - 1].length === 3) {
            // Es formato paraguayo, remover todos los puntos
            cleanPrice = cleanPrice.replace(/\./g, '');
        }
    }
    // Si tiene tanto punto como coma, asumir que punto es separador de miles
    else if (cleanPrice.includes('.') && cleanPrice.includes(',')) {
        cleanPrice = cleanPrice.replace(/\./g, '').replace(',', '.');
    } 
    // Si solo tiene puntos y hay múltiples, son separadores de miles
    else if (cleanPrice.includes('.') && (cleanPrice.match(/\./g) || []).length > 1) {
        cleanPrice = cleanPrice.replace(/\./g, '');
    } 
    // Si tiene un solo punto y más de 2 dígitos después, es separador de miles
    else if (cleanPrice.includes('.')) {
        const parts = cleanPrice.split('.');
        if (parts.length === 2 && parts[1].length > 2) {
            cleanPrice = cleanPrice.replace('.', '');
        }
    } 
    // Si solo tiene coma, convertir a punto decimal
    else if (cleanPrice.includes(',')) {
        cleanPrice = cleanPrice.replace(',', '.');
    }
    
    return parseFloat(cleanPrice) || 0;
}


function hasVisiblePromo(product) {
    if (!product) return false;

    const hasPromoFlag = Boolean(product.has_promo || product.promo_label || product.price_original);
    if (!hasPromoFlag) return false;

    if (product.price_original) {
        return parsePrice(product.price_original) > parsePrice(product.price);
    }

    return Boolean(product.has_promo);
}

function renderProductPriceHTML(product, options = {}) {
    const current = formatPrice((product && product.price) || 0);
    const hasPromoFlag = Boolean(product && (product.has_promo || product.promo_label || product.price_original));
    const label = ((product && product.promo_label) || 'PROMO').trim() || 'PROMO';
    const labelHtml = hasPromoFlag
        ? ` <span style="display:inline-block;margin-left:6px;padding:1px 6px;border-radius:999px;background:rgba(211, 47, 47, 0.12);color:#D32F2F;font-size:0.72em;font-weight:700;">${label}</span>`
        : '';

    if (!hasVisiblePromo(product)) {
        return `${current}${labelHtml}`;
    }

    const original = formatPrice(product.price_original);
    return `<span style="font-weight:700;color:#D32F2F;">${current}</span> <span style="text-decoration:line-through;opacity:0.75;">${original}</span>${labelHtml}`;
}

function renderModalPriceHTML(product, fallbackPrice) {
    const currentValue = (product && product.price) || fallbackPrice || 0;
    const current = formatPrice(currentValue);
    const hasPromoFlag = Boolean(product && (product.has_promo || product.promo_label || product.price_original));
    const label = ((product && product.promo_label) || 'PROMO').trim() || 'PROMO';

    const hasDiscount = Boolean(product && product.price_original) &&
        (parsePrice(product.price_original) > parsePrice(currentValue));

    if (!hasDiscount) {
        if (hasPromoFlag) {
            return `Precio: ${current}<br><small style="color:#D32F2F;font-weight:700;">${label}</small>`;
        }
        return `Precio: ${current}`;
    }

    const original = formatPrice(product.price_original);
    return `Precio: <span style="font-weight:700;color:#D32F2F;">${current}</span> <span style="text-decoration:line-through;opacity:0.75;">${original}</span><br><small style="color:#D32F2F;font-weight:700;">${label}</small>`;
}

function normalizeToppings(toppingsRaw) {
    if (!Array.isArray(toppingsRaw)) return [];

    return toppingsRaw.map(top => ({
        topping_id: top.id || top.topping_id || null,
        nombre: (top.nombre || '').toString().trim(),
        precio_extra: parsePrice(top.precio_extra || 0),
        incluido_en_precio: Boolean(top.incluido_en_precio)
    })).filter(top => top.nombre);
}

function formatToppingsText(toppings) {
    if (!Array.isArray(toppings) || toppings.length === 0) return '';
    return toppings.map(top => {
        const qty = Number(top.cantidad || 1);
        return qty > 1 ? `${top.nombre} x${qty}` : top.nombre;
    }).join(', ');
}

function updateToppingQuantityControl(inputId, change) {
    const input = document.getElementById(inputId);
    if (!input) return;

    const current = parseInt(input.value || '0', 10);
    const next = Math.max(0, Math.min(20, current + change));
    input.value = String(next);
}

function getSelectedToppingsFromModal() {
    const selected = [];
    const quantityInputs = document.querySelectorAll('.modal-topping-quantity');

    quantityInputs.forEach(input => {
        const cantidad = parseInt(input.value || '0', 10);
        if (!Number.isFinite(cantidad) || cantidad <= 0) return;

        const toppingId = input.dataset.toppingId ? Number(input.dataset.toppingId) : null;
        const nombre = (input.dataset.toppingName || '').trim();
        const precioExtra = parsePrice(input.dataset.toppingPrice || 0);
        const incluidoEnPrecio = input.dataset.toppingIncluded === 'true';

        if (!nombre) return;

        selected.push({
            topping_id: toppingId,
            nombre,
            precio_extra: precioExtra,
            incluido_en_precio: incluidoEnPrecio,
            cantidad
        });
    });

    return selected;
}


function calculateToppingsExtra(toppings) {
    if (!Array.isArray(toppings) || toppings.length === 0) return 0;

    return toppings.reduce((sum, top) => {
        if (top.incluido_en_precio) return sum;
        const qty = Math.max(1, Number(top.cantidad || 1));
        const price = parsePrice(top.precio_extra || 0);
        return sum + (price * qty);
    }, 0);
}

function toppingsSignature(toppings) {
    if (!Array.isArray(toppings) || toppings.length === 0) return '';

    return toppings
        .map(top => `${top.topping_id || top.nombre}:${top.cantidad || 1}`)
        .sort()
        .join('|');
}

function buildItemNotes(item) {
    const notes = (item.notes || '').trim();
    const toppingsText = formatToppingsText(item.toppings || []);

    if (notes && toppingsText) return `${notes} | Toppings: ${toppingsText}`;
    if (toppingsText) return `Toppings: ${toppingsText}`;
    return notes;
}

// Carga de datos
async function loadProductData() {
    try {
        // Verificar si los datos ya están embebidos en el HTML
        if (window.businessData && window.businessData.productos_data) {
            const data = window.businessData.productos_data;
            
            const validatedProducts = (data.allProducts || []).map(product => {
                if (!product || typeof product !== 'object') return null;
                const section = product.section || product.category || '';
                return {
                    name: product.name || '',
                    section: section,
                    price: product.price || '',
                    caracteristicas: Array.isArray(product.caracteristicas) ? product.caracteristicas : [],
                    ...product,
                    section: section
                };
            }).filter(Boolean);

            productDatabase = data.productDatabase || {};
            allProducts = validatedProducts;
            productDetails = data.productDetails || {};
            negocioInfo = window.businessData.negocio || {};
            categorias = data.categorias || {};
            
            await loadMetodosPago();
            initializeApp();
            return;
        }
        
        // Fallback: hacer fetch si no hay datos embebidos (compatibilidad con plantillas antiguas)
        if (!window.SELECTED_BUSINESS_ID) throw new Error('No se pudo determinar el ID del negocio');
        
        const response = await fetch(`/api/products?business_id=${window.SELECTED_BUSINESS_ID}`);
        if (!response.ok) throw new Error(`Error HTTP: ${response.status}`);
        
        const data = await response.json();
        if (!data || !data.productDatabase || !data.allProducts) throw new Error('Datos de respuesta inválidos');
        
        const validatedProducts = (data.allProducts || []).map(product => {
            if (!product || typeof product !== 'object') return null;
            const section = product.section || product.category || '';
            return {
                name: product.name || '',
                section: section,
                price: product.price || '',
                caracteristicas: Array.isArray(product.caracteristicas) ? product.caracteristicas : [],
                ...product,
                section: section
            };
        }).filter(Boolean);

        productDatabase = data.productDatabase || {};
        allProducts = validatedProducts;
        productDetails = data.productDetails || {};
        negocioInfo = data.negocio || {};
        categorias = data.categorias || {};
        
        await loadMetodosPago();
        initializeApp();
    } catch (error) {
        showErrorMessage(`No se pudieron cargar los productos: ${error.message}`);
        initializeApp();
    }
}

// Cargar métodos de pago
async function loadMetodosPago() {
    try {
        if (!window.SELECTED_BUSINESS_ID) {
            return;
        }
        
        const response = await fetch(`/api/metodos-pago?business_id=${window.SELECTED_BUSINESS_ID}`);
        if (!response.ok) throw new Error(`Error HTTP: ${response.status}`);
        
        const data = await response.json();
        metodosPago = data.metodos || [];
        cargarSelectMetodosPago();
    } catch (error) {
        metodosPago = [];
    }
}

// Llenar el selector de métodos de pago
function cargarSelectMetodosPago() {
    const select = document.getElementById('paymentMethod');
    if (!select) return;
    
    // Limpiar opciones existentes (excepto la primera)
    while (select.options.length > 1) {
        select.remove(1);
    }
    
    // Agregar métodos de pago
    metodosPago.forEach(metodo => {
        const option = document.createElement('option');
        option.value = metodo.id;
        option.textContent = metodo.nombre;
        option.dataset.metodo = JSON.stringify(metodo);
        select.appendChild(option);
    });
    
    // Agregar listener para guardar método seleccionado
    select.addEventListener('change', function() {
        const selectedOption = this.options[this.selectedIndex];
        if (selectedOption && selectedOption.value) {
            try {
                metodoPagoSeleccionado = JSON.parse(selectedOption.dataset.metodo);
            } catch (error) {
                metodoPagoSeleccionado = null;
            }
        } else {
            metodoPagoSeleccionado = null;
        }
    });
}

function getCurrentBusinessStorageId() {
    return window.SELECTED_BUSINESS_ID || window.BUSINESS_DOMAIN || window.SELECTED_CLIENT || 'default';
}

function saveCustomerProfileToStorage(profile) {
    try {
        if (!profile || !profile.nombre) return;

        const customerData = {
            nombre: String(profile.nombre || '').trim(),
            mesa: String(profile.mesa || '').trim(),
            tipoPedido: String(profile.tipoPedido || '').trim(),
            paymentMethodId: String(profile.paymentMethodId || '').trim()
        };

        const payload = {
            data: customerData,
            timestamp: Date.now(),
            businessId: getCurrentBusinessStorageId()
        };

        localStorage.setItem(CUSTOMER_PROFILE_STORAGE_KEY, JSON.stringify(payload));
    } catch (error) {
        // Error silencioso
    }
}

function loadCustomerProfileFromStorage() {
    try {
        const raw = localStorage.getItem(CUSTOMER_PROFILE_STORAGE_KEY);
        if (!raw) return null;

        const payload = JSON.parse(raw);
        const isValidPayload = payload && typeof payload === 'object' && payload.data;
        if (!isValidPayload) {
            localStorage.removeItem(CUSTOMER_PROFILE_STORAGE_KEY);
            return null;
        }

        const expired = !payload.timestamp || (Date.now() - payload.timestamp) >= CUSTOMER_PROFILE_TTL_MS;
        const fromOtherBusiness = payload.businessId !== getCurrentBusinessStorageId();
        if (expired || fromOtherBusiness) {
            localStorage.removeItem(CUSTOMER_PROFILE_STORAGE_KEY);
            return null;
        }

        return payload.data;
    } catch (error) {
        localStorage.removeItem(CUSTOMER_PROFILE_STORAGE_KEY);
        return null;
    }
}

function applySavedCustomerProfile() {
    const profile = loadCustomerProfileFromStorage();
    if (!profile) return;

    const customerNameInput = document.getElementById('customerName');
    const tableNumberInput = document.getElementById('tableNumber');
    const tipoPedidoSelect = document.getElementById('tipoPedido');
    const paymentMethodSelect = document.getElementById('paymentMethod');

    if (customerNameInput && profile.nombre) {
        customerNameInput.value = profile.nombre;
    }

    if (tipoPedidoSelect && profile.tipoPedido) {
        const optionExists = Array.from(tipoPedidoSelect.options).some(opt => opt.value === profile.tipoPedido);
        if (optionExists) {
            tipoPedidoSelect.value = profile.tipoPedido;
            cambiarTipoPedido();
        }
    }

    if (tableNumberInput && profile.mesa) {
        tableNumberInput.value = profile.mesa;
    }

    if (paymentMethodSelect && profile.paymentMethodId) {
        const optionExists = Array.from(paymentMethodSelect.options).some(opt => opt.value === profile.paymentMethodId);
        if (optionExists) {
            paymentMethodSelect.value = profile.paymentMethodId;
            paymentMethodSelect.dispatchEvent(new Event('change'));
        }
    }
}

function triggerHardRefresh() {
    try {
        const url = new URL(window.location.href);
        url.searchParams.set('_hr', String(Date.now()));
        window.location.replace(url.toString());
    } catch (error) {
        window.location.reload();
    }
}

function scheduleHardRefresh() {
    window.setInterval(() => {
        triggerHardRefresh();
    }, HARD_REFRESH_INTERVAL_MS);
}

function clearExpiredData() {
    try {
        const twoHoursInMs = 2 * 60 * 60 * 1000; // 2 horas en milisegundos
        const currentTime = Date.now();
        const currentBusinessId = getCurrentBusinessStorageId();
        
        // Limpiar carrito expirado
        const savedCart = localStorage.getItem(CART_STORAGE_KEY);
        if (savedCart) {
            try {
                const cartData = JSON.parse(savedCart);
                if (cartData && typeof cartData === 'object' && cartData.data) {
                    if (!cartData.timestamp || 
                        (currentTime - cartData.timestamp) >= twoHoursInMs ||
                        cartData.businessId !== currentBusinessId) {
                        localStorage.removeItem(CART_STORAGE_KEY);
                    }
                } else {
                    // Formato anterior, limpiar
                    localStorage.removeItem(CART_STORAGE_KEY);
                }
            } catch (e) {
                localStorage.removeItem(CART_STORAGE_KEY);
            }
        }
        
        // Limpiar pedidos expirados
        const savedOrders = localStorage.getItem(COMPLETED_ORDERS_STORAGE_KEY);
        if (savedOrders) {
            try {
                const ordersData = JSON.parse(savedOrders);
                if (ordersData && typeof ordersData === 'object' && ordersData.data) {
                    if (!ordersData.timestamp || 
                        (currentTime - ordersData.timestamp) >= twoHoursInMs ||
                        ordersData.businessId !== currentBusinessId) {
                        localStorage.removeItem(COMPLETED_ORDERS_STORAGE_KEY);
                    }
                } else {
                    // Formato anterior, limpiar
                    localStorage.removeItem(COMPLETED_ORDERS_STORAGE_KEY);
                }
            } catch (e) {
                localStorage.removeItem(COMPLETED_ORDERS_STORAGE_KEY);
            }
        }

        // Limpiar perfil de cliente expirado
        loadCustomerProfileFromStorage();
    } catch (error) {
        // Error silencioso
    }
}

function initializeApp() {
    clearExpiredData(); // Limpiar datos expirados al iniciar
    updateBusinessName();
    setupDarkbotAssistant();
    generateNavigationMenu();
    generateProductSections();
    setupMenuEventListeners();
    addClickIconsToProducts();
    setupSearchFunctionality();
    setupStickyNavbar();
    updateCartCount();
    loadCartFromStorage();
    loadCompletedOrdersFromStorage();
    applySavedCustomerProfile();
}

function setupDarkbotAssistant() {
    const bubble = document.getElementById('darkbotBubble');
    const modal = document.getElementById('darkbotModal');
    const tutorialNext = document.getElementById('darkbotTutorialNext');
    const darkbotForm = document.getElementById('darkbotForm');
    const darkbotInput = document.getElementById('darkbotInput');

    if (bubble && !bubble.dataset.bound) {
        bubble.addEventListener('click', openDarkbotModal);
        bubble.dataset.bound = 'true';
    }

    if (modal && !modal.dataset.bound) {
        modal.addEventListener('click', function(event) {
            if (event.target === modal) {
                closeDarkbotModal();
            }
        });
        modal.dataset.bound = 'true';
    }

    document.querySelectorAll('[data-darkbot-search]').forEach(button => {
        if (button.dataset.bound) return;

        button.addEventListener('click', () => {
            const searchTerm = (button.dataset.darkbotSearch || '').trim();
            triggerDarkbotSearch(searchTerm);
        });

        button.dataset.bound = 'true';
    });

    document.querySelectorAll('[data-darkbot-open-cart]').forEach(button => {
        if (button.dataset.bound) return;

        button.addEventListener('click', () => {
            appendDarkbotUserMessage('Abrir carrito');
            appendDarkbotBotMessage('Perfecto. Revisa tu carrito, completa tus datos y envía el pedido.');
            closeDarkbotModal();
            openUnifiedModal('cart');
        });

        button.dataset.bound = 'true';
    });

    document.querySelectorAll('[data-darkbot-question]').forEach(button => {
        if (button.dataset.bound) return;

        button.addEventListener('click', () => {
            handleDarkbotUserQuestion((button.dataset.darkbotQuestion || '').trim());
        });

        button.dataset.bound = 'true';
    });

    if (darkbotForm && !darkbotForm.dataset.bound) {
        darkbotForm.addEventListener('submit', function(event) {
            event.preventDefault();
            const question = (darkbotInput?.value || '').trim();
            if (!question) return;
            darkbotInput.value = '';
            handleDarkbotUserQuestion(question);
        });
        darkbotForm.dataset.bound = 'true';
    }

    if (tutorialNext && !tutorialNext.dataset.bound) {
        tutorialNext.addEventListener('click', advanceDarkbotOrderTutorial);
        tutorialNext.dataset.bound = 'true';
    }
}

function openDarkbotModal() {
    const modal = document.getElementById('darkbotModal');
    const darkbotInput = document.getElementById('darkbotInput');
    if (!modal) return;

    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    if (!darkbotGreetingShown) {
        playDarkbotGreeting();
    }
    setTimeout(() => {
        darkbotInput?.focus();
    }, 120);
}

function closeDarkbotModal() {
    const modal = document.getElementById('darkbotModal');
    if (!modal) return;

    modal.classList.remove('active');
    const activeModals = document.querySelectorAll('.modal-overlay.active, .modal-overlay[style*="display: flex"]');
    if (activeModals.length === 0) {
        forceRestoreBodyScroll();
    }
}

function triggerDarkbotSearch(searchTerm) {
    const searchInput = document.getElementById('searchInput');
    if (!searchInput || !searchTerm) return;

    appendDarkbotUserMessage(`Buscar ${searchTerm}`);
    appendDarkbotBotMessage(`Claro. Te muestro opciones para "${searchTerm}". Abre un producto y agrégalo al carrito.`);
    closeDarkbotModal();
    searchInput.value = searchTerm;
    searchInput.focus();
    isUserTyping = true;
    cleanupSearchTypingAnimation();
    displaySearchResults(searchProducts(searchTerm));
    window.scrollTo({
        top: 0,
        behavior: 'smooth'
    });
}

function appendDarkbotUserMessage(text) {
    appendDarkbotMessage(text, 'user');
}

function appendDarkbotBotMessage(text, dedupe = false) {
    appendDarkbotMessage(text, 'bot', dedupe);
}

function appendDarkbotMessage(text, role, dedupe = false) {
    const container = document.getElementById('darkbotMessages');
    if (!container || !text) return;

    if (dedupe) {
        const lastMessage = container.lastElementChild;
        if (lastMessage && lastMessage.textContent === text) {
            return;
        }
    }

    const message = document.createElement('div');
    message.className = `darkbot-message ${role}`;
    message.textContent = text;
    container.appendChild(message);
    container.scrollTop = container.scrollHeight;
}

function playDarkbotGreeting() {
    darkbotGreetingShown = true;
    typeDarkbotBotMessage('Hola, soy tu asistente de pedidos. Escribe tu pregunta y te ayudo paso a paso.', showDarkbotQuickOptions);
}

function typeDarkbotBotMessage(text, onComplete = null) {
    const container = document.getElementById('darkbotMessages');
    if (!container || !text) return;

    const typingBubble = document.createElement('div');
    typingBubble.className = 'darkbot-message bot typing-letter';
    typingBubble.textContent = '';
    container.appendChild(typingBubble);
    container.scrollTop = container.scrollHeight;

    if (darkbotTypingTimeout) {
        clearTimeout(darkbotTypingTimeout);
    }

    let index = 0;
    const writeNextCharacter = () => {
        if (!typingBubble.isConnected) return;

        if (index >= text.length) {
            typingBubble.classList.remove('typing-letter');
            if (typeof onComplete === 'function') {
                onComplete();
            }
            return;
        }

        typingBubble.textContent += text.charAt(index);
        index += 1;
        container.scrollTop = container.scrollHeight;
        darkbotTypingTimeout = setTimeout(writeNextCharacter, 22);
    };

    darkbotTypingTimeout = setTimeout(writeNextCharacter, 180);
}

function showDarkbotQuickOptions() {
    const quickOptions = document.getElementById('darkbotQuickOptions');
    const optionsTitle = document.getElementById('darkbotOptionsTitle');
    if (!quickOptions) return;

    quickOptions.classList.remove('is-hidden');
    if (optionsTitle) {
        optionsTitle.classList.remove('is-hidden');
    }

    const optionItems = Array.from(quickOptions.querySelectorAll('.darkbot-option-item'));
    optionItems.forEach((item, index) => {
        setTimeout(() => {
            item.classList.remove('is-hidden');
        }, index * 180);
    });
}

function normalizeDarkbotText(text) {
    return (text || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
}

function handleDarkbotUserQuestion(question) {
    if (!question) return;

    appendDarkbotUserMessage(question);
    respondToDarkbotQuestion(question);
}

function respondToDarkbotQuestion(question) {
    const normalizedQuestion = normalizeDarkbotText(question);
    const matchedEntry = DARKBOT_KNOWLEDGE_BASE.find(entry =>
        entry.keywords.some(keyword => normalizedQuestion.includes(normalizeDarkbotText(keyword)))
    );

    if (!matchedEntry) {
        typeDarkbotBotMessage('Puedo ayudarte con pedidos, combos, hamburguesas, bebidas, carrito o explicarte cómo pedir.');
        return;
    }

    typeDarkbotBotMessage(matchedEntry.response, () => {
        setTimeout(() => {
            if (matchedEntry.action === 'tutorial') {
                startDarkbotOrderTutorial();
                return;
            }

            if (matchedEntry.action === 'search' && matchedEntry.searchTerm) {
                triggerDarkbotSearch(matchedEntry.searchTerm);
                return;
            }

            if (matchedEntry.action === 'cart') {
                closeDarkbotModal();
                openUnifiedModal('cart');
            }
        }, 2000);
    });
}

function handleDarkbotQuestion(question) {
    handleDarkbotUserQuestion(question);
}

function legacyHandleDarkbotQuestion(question) {
    if (!question) return;

    appendDarkbotUserMessage(question);

    const normalizedQuestion = question.toLowerCase();
    if (normalizedQuestion.includes('cómo') || normalizedQuestion.includes('pedido')) {
        appendDarkbotBotMessage('Paso 1: busca un producto. Paso 2: abre su detalle. Paso 3: elige cantidad y agrégalo. Paso 4: abre el carrito y envía tu pedido.');
        startDarkbotOrderTutorial();
        return;
    }

    if (normalizedQuestion.includes('rápido')) {
        appendDarkbotBotMessage('Para pedir rápido, empieza por combos o hamburguesas. Cuando agregues algo, te llevo al carrito.');
        return;
    }

    if (normalizedQuestion.includes('terminar')) {
        appendDarkbotBotMessage('Si ya elegiste productos, abre el carrito, revisa cantidades, completa tus datos y envía el pedido.');
        return;
    }

    appendDarkbotBotMessage('Puedo ayudarte a buscar productos, agregarlos al carrito y terminar tu pedido.');
}

function startDarkbotOrderTutorial() {
    stopDarkbotOrderTutorial();
    closeDarkbotModal();
    toggleDarkbotConversationBubbles(false);

    darkbotTutorialSteps = [
        {
            target: () => document.getElementById('searchInput'),
            text: 'Paso 1. Usa este buscador para encontrar lo que quieres pedir.'
        },
        {
            target: () => {
                const firstCard = document.querySelector('.product-card');
                if (firstCard) {
                    firstCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
                return firstCard;
            },
            text: 'Paso 2. Toca un producto para abrir su detalle.'
        },
        {
            target: () => document.querySelector('.nav-cart-button'),
            text: 'Paso 3. Después de agregar productos, toca aquí para revisar tu carrito.'
        },
        {
            target: () => document.querySelector('.nav-cart-button'),
            text: 'Paso 4. En el carrito completas tus datos y envías el pedido.'
        }
    ];
    darkbotTutorialStepIndex = -1;
    advanceDarkbotOrderTutorial();
}

function stopDarkbotOrderTutorial() {
    darkbotTutorialSteps = [];
    darkbotTutorialStepIndex = -1;
    toggleDarkbotConversationBubbles(true);

    const tutorial = document.getElementById('darkbotTutorial');
    if (tutorial) {
        tutorial.classList.remove('active');
        tutorial.setAttribute('aria-hidden', 'true');
    }
}

function advanceDarkbotOrderTutorial() {
    if (!darkbotTutorialSteps.length) {
        stopDarkbotOrderTutorial();
        return;
    }

    darkbotTutorialStepIndex += 1;
    if (darkbotTutorialStepIndex >= darkbotTutorialSteps.length) {
        stopDarkbotOrderTutorial();
        return;
    }

    const step = darkbotTutorialSteps[darkbotTutorialStepIndex];
    const element = step.target();
    if (!element) {
        advanceDarkbotOrderTutorial();
        return;
    }

    showDarkbotTutorialStep(element, step.text, darkbotTutorialStepIndex === darkbotTutorialSteps.length - 1);
}

function showDarkbotTutorialStep(element, text, isLastStep = false) {
    const tutorial = document.getElementById('darkbotTutorial');
    const tutorialText = document.getElementById('darkbotTutorialText');
    const tutorialNext = document.getElementById('darkbotTutorialNext');
    if (!tutorial || !tutorialText || !tutorialNext || !element) return;

    const rect = element.getBoundingClientRect();
    const bubbleWidth = window.innerWidth <= 480 ? 220 : 320;
    const left = Math.max(12, Math.min(window.innerWidth - bubbleWidth - 12, rect.left));
    const top = Math.max(90, rect.top - 78);

    tutorialText.textContent = text;
    tutorialNext.textContent = isLastStep ? 'Finalizar' : 'Siguiente';
    tutorial.classList.add('active');
    tutorial.setAttribute('aria-hidden', 'false');
    tutorial.style.transform = `translate(${left}px, ${top}px)`;
}

function toggleDarkbotConversationBubbles(visible) {
    const launcher = document.querySelector('.darkbot-launcher');
    if (!launcher) return;

    launcher.classList.toggle('tutorial-active', !visible);
}

// UI
function updateBusinessName() {
    // Mostrar la pantalla de introducción
    showIntroAnimation();
}

function showIntroAnimation() {
    const introScreen = document.getElementById('introScreen');
    const introLogo = document.getElementById('introLogo');
    const introLogoImage = document.getElementById('introLogoImage');
    const introTitle = document.getElementById('introTitle');
    const introSlogan = document.getElementById('introSlogan');
    
    if (!negocioInfo || !negocioInfo.nombre) {
        // Si no hay datos del negocio, mostrar menú directamente
        hideIntroAndShowMenu();
        return;
    }
    
    // Configurar y mostrar el logo o título
    if (negocioInfo.logo && negocioInfo.logo.trim() !== '') {
        introLogoImage.src = negocioInfo.logo;
        introLogoImage.alt = negocioInfo.nombre;
        
        introLogoImage.onerror = () => {
            // Si falla la carga del logo, mostrar título
            introLogo.style.display = 'none';
            introTitle.textContent = negocioInfo.nombre;
            introTitle.style.display = 'block';
        };
        
        introLogoImage.onload = () => {
            introLogo.style.display = 'block';
            document.title = negocioInfo.nombre;
        };
    } else {
        // Mostrar título si no hay logo
        introTitle.textContent = negocioInfo.nombre;
        introTitle.style.display = 'block';
    }
    
    // Configurar slogan si existe
    if (negocioInfo.slogan && negocioInfo.slogan.trim() !== '') {
        introSlogan.textContent = negocioInfo.slogan;
        introSlogan.style.display = 'block';
        
        // Ocultar la pantalla después de 5 segundos (2s logo + 2s slogan + 1s extra)
        setTimeout(() => {
            hideIntroAndShowMenu();
        }, 5000);
    } else {
        // Sin slogan, ocultar después de 3 segundos
        setTimeout(() => {
            hideIntroAndShowMenu();
        }, 3000);
    }
}

function hideIntroAndShowMenu() {
    const introScreen = document.getElementById('introScreen');
    const mainContainer = document.getElementById('mainContainer');
    
    // Agregar clase de fade out
    introScreen.classList.add('fade-out');
    
    // Después de la animación, mostrar el menú
    setTimeout(() => {
        introScreen.style.display = 'none';
        mainContainer.style.display = 'block';
    }, 800); // Duración de la animación de fade out
}

// Función eliminada - ya no necesaria para la nueva animación de intro
// function restartHeaderAnimations() { ... }

// Menú y navegación
function getOrderedCategories() {
    return Object.keys(productDatabase).sort((a, b) => {
        const ordenA = (categorias[a] && categorias[a].orden) || 0;
        const ordenB = (categorias[b] && categorias[b].orden) || 0;
        return ordenA === ordenB ? a.localeCompare(b) : ordenA - ordenB;
    });
}

function getCategoriesWithProducts() {
    return getOrderedCategories().filter(categoryKey => {
        const products = productDatabase[categoryKey];
        return products && products.length > 0;
    });
}

function generateNavigationMenu() {
    const dropdownList = document.querySelector('.dropdown-list');
    if (!dropdownList || !areDataLoaded()) return;
    
    dropdownList.innerHTML = '';
    getCategoriesWithProducts().forEach(categoryKey => {
        if (!categoryKey || categoryKey === 'undefined' || categoryKey.trim() === '') return;
        
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.href = `#${categoryKey}`;
        link.className = 'dropdown-link';
        link.textContent = categoryKey.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        
        li.appendChild(link);
        dropdownList.appendChild(li);
    });
    
    setupMenuEventListeners();
}

function setupMenuEventListeners() {
    document.querySelectorAll('.dropdown-link').forEach(link => {
        link.addEventListener('click', function(e) {
            const href = this.getAttribute('href');
            if (href && href.startsWith('#')) {
                e.preventDefault();
                const targetElement = document.querySelector(href);
                if (targetElement) {
                    const navbarHeight = document.querySelector('.navbar').offsetHeight;
                    window.scrollTo({
                        top: targetElement.offsetTop - navbarHeight - 20,
                        behavior: 'smooth'
                    });
                }
                closeMenu();
            }
        });
    });
}

function toggleMenu() {
    const dropdown = document.getElementById('dropdownMenu');
    const arrow = document.getElementById('menuArrow');
    
    if (dropdown.classList.contains('opacity-0')) {
        dropdown.classList.remove('opacity-0', 'invisible', 'scale-95');
        dropdown.classList.add('opacity-100', 'visible', 'scale-100');
        arrow.style.transform = 'rotate(180deg)';
    } else {
        dropdown.classList.remove('opacity-100', 'visible', 'scale-100');
        dropdown.classList.add('opacity-0', 'invisible', 'scale-95');
        arrow.style.transform = 'rotate(0deg)';
    }
}

function closeMenu() {
    const dropdown = document.getElementById('dropdownMenu');
    const arrow = document.getElementById('menuArrow');
    
    dropdown.classList.remove('opacity-100', 'visible', 'scale-100');
    dropdown.classList.add('opacity-0', 'invisible', 'scale-95');
    arrow.style.transform = 'rotate(0deg)';
}

// Productos
function generateProductSections() {
    const mainContainer = document.querySelector('.main-container > div');
    const navbarSpacer = document.getElementById('navbarSpacer');
    
    if (!mainContainer || !navbarSpacer) return;
    
    document.querySelectorAll('.section-title, .products-grid').forEach(section => section.remove());
    
    if (!areDataLoaded()) {
        showLoadingMessage();
        return;
    }
    
    hideLoadingMessage();
    
    if (Object.keys(productDatabase).length === 0) {
        const noProductsDiv = document.createElement('div');
        noProductsDiv.innerHTML = `
            <div style="text-align: center; padding: 40px; font-size: 18px; color: #ffffff;">
                <p>No hay productos disponibles en este momento.</p>
                <p>Por favor, inténtalo más tarde.</p>
            </div>
        `;
        mainContainer.insertBefore(noProductsDiv, document.getElementById('pedir'));
        return;
    }
    
    getOrderedCategories().forEach(sectionKey => {
        if (!sectionKey || sectionKey === 'undefined' || sectionKey.trim() === '') return;
        
        const products = productDatabase[sectionKey];
        if (!products || products.length === 0) return;
        
        const sectionTitle = document.createElement('h2');
        sectionTitle.id = sectionKey;
        sectionTitle.setAttribute('data-category', sectionKey.toLowerCase());
        sectionTitle.className = 'section-title';
        sectionTitle.textContent = sectionKey.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
        
        const productsGrid = document.createElement('div');
        productsGrid.className = 'products-grid';
        
        products.forEach(product => {
            const productCard = document.createElement('div');
            productCard.className = 'product-card';
            productCard.onclick = () => openProductModal(product.name, product.price, product.image);
            
            let caracteristicasHtml = '';
            if (product.caracteristicas && product.caracteristicas.length > 0) {
                caracteristicasHtml = `
                    <div class="product-badges">
                        ${product.caracteristicas.map(car => `<span class="product-badge">${car}</span>`).join('')}
                    </div>
                `;
            }
            
            // Las etiquetas se mantienen en el objeto product para búsqueda, pero no se muestran visualmente
            // Las etiquetas se usan para encontrar productos mediante la función searchProducts()
            
            productCard.innerHTML = `
                <div class="product-image" data-bg-image="${product.image || 'https://via.placeholder.com/300x200?text=Sin+Imagen'}">
                    ${caracteristicasHtml}
                </div>
                <div class="product-info">
                    <p class="product-name-below">${product.name}</p>
                    <p class="price-text">${renderProductPriceHTML(product, { showLabel: false })}</p>
                </div>
            `;
            
            productsGrid.appendChild(productCard);
        });
        
        mainContainer.insertBefore(sectionTitle, document.getElementById('pedir'));
        mainContainer.insertBefore(productsGrid, document.getElementById('pedir'));
    });
    
    setTimeout(() => {
        addClickIconsToProducts();
        // Inicializar lazy loading para imágenes de productos
        initLazyLoading();
    }, 100);
}

// Lazy loading para imágenes de productos usando Intersection Observer
function initLazyLoading() {
    // Lazy load para background images
    const lazyBackgrounds = document.querySelectorAll('[data-bg-image]');
    
    if ('IntersectionObserver' in window) {
        // Observer para background images
        const bgObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const element = entry.target;
                    const bgImage = element.dataset.bgImage;
                    if (bgImage) {
                        element.style.backgroundImage = `url("${bgImage}")`;
                        element.removeAttribute('data-bg-image');
                        observer.unobserve(element);
                    }
                }
            });
        }, {
            rootMargin: '50px'
        });
        
        lazyBackgrounds.forEach(element => bgObserver.observe(element));
    } else {
        // Fallback para navegadores sin Intersection Observer
        lazyBackgrounds.forEach(element => {
            const bgImage = element.dataset.bgImage;
            if (bgImage) {
                element.style.backgroundImage = `url("${bgImage}")`;
                element.removeAttribute('data-bg-image');
            }
        });
    }
}

function addClickIconsToProducts() {
    document.querySelectorAll('.product-overlay').forEach(overlay => {
        if (!overlay.querySelector('.click-icon')) {
            const clickIcon = document.createElement('div');
            clickIcon.className = 'click-icon';
            clickIcon.innerHTML = `
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 271.36 293.33" width="24" height="24">
                    <defs><style>.cls-1{fill:#fff;}</style></defs>
                    <g id="Capa_2" data-name="Capa 2">
                        <g id="Capa_1-2" data-name="Capa 1">
                            <path class="cls-1" d="M102.08,184.43l-9.71-20.84Q73.74,123.65,55.11,83.71C50,72.72,52.86,60.49,62,54.26c11.61-7.95,27.14-3.45,33.57,9.84,3.91,8.1,7.63,16.29,11.43,24.44.35.74.73,1.46,1.25,2.51,4.54-5.86,10.22-9.28,17.51-9.55s13.15,2.59,18.25,7.93c4.35-6.35,10.15-10.18,17.84-10.6s13.78,2.68,19,8.31c1.05-1.25,2-2.48,3-3.59,11-11.37,29.69-7.82,36.74,7,5.17,10.89,10.21,21.83,15.3,32.75,6.24,13.39,12.43,26.81,18.73,40.17,2.26,4.8,3.07,9.86,3.52,15.08,1.11,12.75,2.24,25.5,3.7,38.2.38,3.37,1.83,6.66,3.12,9.85,1.51,3.75,3.41,7.33,5.08,11,2.89,6.35,1,11.22-5.34,14.18q-37.15,17.28-74.29,34.59c-4.19,1.95-8.36,3.93-12.57,5.85-5.38,2.44-10.4.64-13.08-4.68q-1.17-2.32-2.19-4.71a26.12,26.12,0,0,0-10.5-12.2q-31.47-19.49-63-38.93c-5.7-3.5-11.52-6.8-17.21-10.31C64,216.56,60,209.32,60.2,200.13c.2-8.67,4.27-15.34,12.07-19.38A21.37,21.37,0,0,1,90,179.8C93.82,181.18,97.55,182.68,102.08,184.43Zm157.67,57.09c-1-2.11-1.84-4-2.72-5.83-2.6-5.44-5.45-10.84-6.09-16.93-1.45-13.87-2.63-27.77-4.05-41.65a25,25,0,0,0-1.81-7.89Q228,132.13,210.6,95.16a11.6,11.6,0,0,0-15.38-6c-5.7,2.58-8.08,9.39-5.4,15.6,1.28,2.95,2.68,5.85,4,8.77q5.43,11.67,10.87,23.34a5.58,5.58,0,0,1-.58,6.28c-1.37,1.68-3.39,2.56-5.29,1.69a9,9,0,0,1-4.16-3.79c-6.91-14.44-13.6-29-20.39-43.49-3-6.43-9.71-9.21-15.56-6.53-6.28,2.88-8.55,9.6-5.46,16.31q8.25,17.88,16.53,35.72c1.69,3.66.85,6.93-2.12,8.33s-6,0-7.71-3.71l-.42-.9q-10.95-23.43-21.91-46.87c-3-6.34-9.7-8.84-15.74-6-5.82,2.72-8,9.53-5.08,15.82q6.5,13.91,13,27.83c2.54,5.46,5.13,10.9,7.55,16.41a5.42,5.42,0,0,1-2.53,7.18,5.53,5.53,0,0,1-7.24-2.44,14,14,0,0,1-.77-1.55q-11.15-23.9-22.27-47.8C98.19,95.74,91.9,82.1,85.44,68.54c-3.22-6.75-11.16-9-16.9-5-4.91,3.4-6.24,9.58-3.39,15.69q21.67,46.46,43.33,92.9,4.92,10.54,9.82,21.09a5,5,0,0,1-.71,6c-1.62,1.76-3.61,1.74-5.7,1-.62-.22-1.23-.47-1.85-.71l-22.86-8.81a11.34,11.34,0,0,0-8.45-.33c-4.52,1.74-7.13,5-7.46,9.85-.38,5.41,2.16,9.24,6.73,12q39.93,24.41,79.78,48.94A38.14,38.14,0,0,1,172.92,279c.34.8.77,1.56,1.21,2.44Z"/>
                            <path class="cls-1" d="M71.7,0a71.68,71.68,0,0,1,70.73,63.13c.42,3.44-1.17,5.9-4,6.28s-5-1.63-5.44-4.86c-3.87-27.44-22.27-46.86-49.51-52.94C46.17,3.28,12.59,31.16,9.85,66.72a61.8,61.8,0,0,0,50.92,65.9,8.68,8.68,0,0,1,3.84,1.48,4.3,4.3,0,0,1,1.07,5.61,4.62,4.62,0,0,1-5.38,2.54A71.48,71.48,0,0,1,61.35.91C64.77.4,68.25.29,71.7,0Z"/>
                            <path class="cls-1" d="M21.18,71.75c0-25.6,19.24-47.3,44.46-50.07a50.42,50.42,0,0,1,55.07,39.44c.69,3.18-.71,5.65-3.56,6.31-2.61.61-4.92-1.05-5.71-4.12-4.64-17.94-17-29.4-34.6-32-23.23-3.47-45.38,15-46,38.59-.44,16,6.45,28.32,20,36.86,2.15,1.35,3.65,2.92,3.17,5.58-.6,3.37-4.16,4.89-7.33,3.1A48.86,48.86,0,0,1,30,100.16,49.77,49.77,0,0,1,21.18,71.75Z"/>
                        </g>
                    </g>
                </svg>
            `;
            overlay.appendChild(clickIcon);
        }
    });
}

// Búsqueda
function searchProducts(searchTerm) {
    if (!searchTerm || searchTerm.length < 2 || !areDataLoaded()) return [];
    
    const term = searchTerm.toLowerCase();
    return allProducts.filter(product => {
        if (!product || typeof product !== 'object') return false;
        
        const matchesName = product.name && typeof product.name === 'string' 
            ? product.name.toLowerCase().includes(term)
            : false;
        
        const matchesSection = product.section && typeof product.section === 'string'
            ? product.section.toLowerCase().includes(term)
            : false;
        
        let matchesCaracteristicas = false;
        if (product.caracteristicas && Array.isArray(product.caracteristicas)) {
            matchesCaracteristicas = product.caracteristicas.some(car => 
                car && typeof car === 'string' && car.toLowerCase().includes(term)
            );
        }
        
        // Búsqueda por etiquetas
        let matchesEtiquetas = false;
        if (product.etiquetas && Array.isArray(product.etiquetas)) {
            matchesEtiquetas = product.etiquetas.some(etiqueta => 
                etiqueta && etiqueta.nombre && 
                typeof etiqueta.nombre === 'string' && 
                etiqueta.nombre.toLowerCase().includes(term)
            );
        }
        
        return matchesName || matchesSection || matchesCaracteristicas || matchesEtiquetas;
    });
}

function displaySearchResults(results) {
    const resultsContainer = document.getElementById('searchResults');
    
    if (results.length === 0) {
        resultsContainer.style.display = 'none';
        return;
    }
    
    resultsContainer.innerHTML = '';
    
    results.forEach(product => {
        const resultItem = document.createElement('div');
        resultItem.className = 'search-result-item';
        resultItem.onclick = () => {
            hideSearchResults();
            const targetSection = product.section || product.category || '';
            
            if (!targetSection) {
                if (product.name && product.price) {
                    openProductModal(product.name, product.price, product.image || '');
                }
                return;
            }
            
            navigateToSection(targetSection);
            
            setTimeout(() => {
                if (product.name && product.price) {
                    openProductModal(product.name, product.price, product.image || '');
                }
            }, 2000);
        };
        
        // Crear HTML para etiquetas si existen (comentado para no mostrar etiquetas)
        let etiquetasHtml = '';
        /*
        if (product.etiquetas && product.etiquetas.length > 0) {
            etiquetasHtml = `
                <div class="search-result-tags">
                    ${product.etiquetas.slice(0, 3).map(etiqueta => `
                        <span class="search-result-tag" style="background-color: ${etiqueta.color || '#3B82F6'}">
                            ${etiqueta.nombre}
                        </span>
                    `).join('')}
                    ${product.etiquetas.length > 3 ? '<span class="search-result-tag-more">+' + (product.etiquetas.length - 3) + '</span>' : ''}
                </div>
            `;
        }
        */
        
        resultItem.innerHTML = `
            <div class="search-result-content">
                <div class="search-result-image">
                    <img src="${product.image}" alt="${product.name}">
                </div>
                <div class="search-result-info">
                    <div class="search-result-title">${product.name}</div>
                    <div class="search-result-price">${renderProductPriceHTML(product, { showLabel: true })}</div>
                </div>
            </div>
        `;
        
        resultsContainer.appendChild(resultItem);
    });
    
    resultsContainer.style.display = 'block';
}

function navigateToSection(section) {
    if (!section) return;
    
    const normalizedSection = section.toLowerCase().trim();
    let sectionElement = 
        document.getElementById(section) ||
        document.querySelector(`[data-category="${normalizedSection}"]`) ||
        Array.from(document.querySelectorAll('.section-title')).find(title => 
            title.textContent.toLowerCase().includes(normalizedSection)
        );
    
    if (!sectionElement) {
        sectionElement = Array.from(document.querySelectorAll('.section-title')).find(title => 
            title.getAttribute('data-category') === normalizedSection ||
            title.textContent.toLowerCase().includes(normalizedSection)
        );
    }
    
    if (!sectionElement) return;
    
    closeMenu();
    
    const navbar = document.querySelector('.navbar');
    const navbarHeight = navbar ? navbar.offsetHeight : 0;
    const offset = sectionElement.offsetTop - navbarHeight - 20;
    
    try {
        window.scrollTo({
            top: offset,
            behavior: 'smooth'
        });
    } catch (error) {
        window.scrollTo(0, offset);
    }
    
    document.getElementById('searchResults').style.display = 'none';
    document.getElementById('searchInput').value = '';
}

function hideSearchResults() {
    setTimeout(() => {
        document.getElementById('searchResults').style.display = 'none';
        fadeInBackground();
    }, 200);
}

// Función para animación de typing en search input
function startSearchTypingAnimation() {
    const searchInput = document.getElementById('searchInput');
    if (!searchInput || isUserTyping || !allProducts || allProducts.length === 0 || !isPageVisible || !typingAnimationEnabled) return;
    
    // Limpiar cualquier intervalo previo
    if (typingInterval) {
        clearInterval(typingInterval);
        typingInterval = null;
    }
    
    // Seleccionar productos aleatorios para la animación
    if (typingProducts.length === 0) {
        const availableProducts = allProducts.filter(p => p.name && p.name.trim() !== '');
        if (availableProducts.length === 0) return;
        
        // Crear lista de sugerencias incluyendo nombres de productos y etiquetas
        const suggestions = [];
        
        // Agregar nombres de productos
        availableProducts.forEach(product => {
            if (product.name) suggestions.push(product.name);
        });
        
        // Agregar etiquetas únicas
        const etiquetasUnicas = new Set();
        availableProducts.forEach(product => {
            if (product.etiquetas && Array.isArray(product.etiquetas)) {
                product.etiquetas.forEach(etiqueta => {
                    if (etiqueta.nombre) etiquetasUnicas.add(etiqueta.nombre);
                });
            }
        });
        
        // Agregar etiquetas a las sugerencias
        etiquetasUnicas.forEach(etiqueta => suggestions.push(etiqueta));
        
        // Seleccionar 5-8 sugerencias aleatorias
        const numSuggestions = Math.min(Math.floor(Math.random() * 4) + 5, suggestions.length);
        for (let i = 0; i < numSuggestions; i++) {
            const randomIndex = Math.floor(Math.random() * suggestions.length);
            typingProducts.push(suggestions[randomIndex]);
        }
    }
    
    startTypingCycle();
}

function startTypingCycle() {
    if (isUserTyping || typingProducts.length === 0 || !isPageVisible || !typingAnimationEnabled) return;
    
    const searchInput = document.getElementById('searchInput');
    if (!searchInput) return;
    
    // Limpiar intervalo previo
    if (typingInterval) {
        clearInterval(typingInterval);
        typingInterval = null;
    }
    
    // Seleccionar producto aleatorio
    const randomProduct = typingProducts[Math.floor(Math.random() * typingProducts.length)];
    currentTypingText = randomProduct;
    currentTypingIndex = 0;
    
    searchInput.placeholder = '';
    
    // Animar escritura
    typingInterval = setInterval(() => {
        if (isUserTyping || !isPageVisible || !typingAnimationEnabled) {
            clearInterval(typingInterval);
            typingInterval = null;
            return;
        }
        
        if (currentTypingIndex < currentTypingText.length) {
            searchInput.placeholder = currentTypingText.substring(0, currentTypingIndex + 1);
            currentTypingIndex++;
        } else {
            // Terminar escritura, esperar y borrar
            clearInterval(typingInterval);
            typingInterval = null;
            setTimeout(() => {
                if (!isUserTyping && isPageVisible && typingAnimationEnabled) {
                    startErasingAnimation();
                }
            }, 2000); // Esperar 2 segundos antes de borrar
        }
    }, 100); // Velocidad de escritura
}

function startErasingAnimation() {
    if (isUserTyping || !isPageVisible || !typingAnimationEnabled) return;
    
    const searchInput = document.getElementById('searchInput');
    if (!searchInput) return;
    
    // Limpiar intervalo previo
    if (typingInterval) {
        clearInterval(typingInterval);
        typingInterval = null;
    }
    
    typingInterval = setInterval(() => {
        if (isUserTyping || !isPageVisible || !typingAnimationEnabled) {
            clearInterval(typingInterval);
            typingInterval = null;
            return;
        }
        
        if (currentTypingIndex > 0) {
            currentTypingIndex--;
            searchInput.placeholder = currentTypingText.substring(0, currentTypingIndex);
        } else {
            // Terminar borrado, esperar y empezar nuevo ciclo
            clearInterval(typingInterval);
            typingInterval = null;
            setTimeout(() => {
                if (!isUserTyping && isPageVisible && typingAnimationEnabled) {
                    startTypingCycle();
                }
            }, 500); // Esperar 0.5 segundos antes del siguiente producto
        }
    }, 50); // Velocidad de borrado (más rápida)
}

function stopSearchTypingAnimation() {
    isUserTyping = true;
    if (typingInterval) {
        clearInterval(typingInterval);
        typingInterval = null;
    }
    
    const searchInput = document.getElementById('searchInput');
    if (searchInput && searchInput.value === '') {
        searchInput.placeholder = 'Buscar productos...';
    }
}

function resumeSearchTypingAnimation() {
    const searchInput = document.getElementById('searchInput');
    if (searchInput && searchInput.value === '') {
        isUserTyping = false;
        setTimeout(() => {
            if (!isUserTyping && isPageVisible && typingAnimationEnabled) {
                startSearchTypingAnimation();
            }
        }, 1000); // Esperar 1 segundo antes de reanudar
    }
}

function cleanupSearchTypingAnimation() {
    if (typingInterval) {
        clearInterval(typingInterval);
        typingInterval = null;
    }
    typingAnimationEnabled = false;
    isUserTyping = true;
    currentTypingText = '';
    currentTypingIndex = 0;
}

// Funciones para desvanecer el fondo durante la búsqueda
function fadeOutBackground() {
    // Desvanecer solo las secciones de productos, no la navbar
    const sections = document.querySelectorAll('.section-title, .products-grid');
    sections.forEach(section => {
        section.style.transition = 'opacity 0.3s ease';
        section.style.opacity = '0.3';
    });
}

function fadeInBackground() {
    // Restaurar solo las secciones de productos
    const sections = document.querySelectorAll('.section-title, .products-grid');
    sections.forEach(section => {
        section.style.transition = 'opacity 0.3s ease';
        section.style.opacity = '1';
    });
}

function setupSearchFunctionality() {
    const searchInput = document.getElementById('searchInput');
    
    if (searchInput) {
        // Event listeners para funcionalidad de búsqueda
        searchInput.addEventListener('input', function(e) {
            const searchTerm = e.target.value.trim();
            const results = searchProducts(searchTerm);
            displaySearchResults(results);
            
            // Controlar desvanecimiento del fondo
            if (searchTerm.length > 0 && results.length > 0) {
                fadeOutBackground();
            } else {
                fadeInBackground();
            }
            
            // Controlar animación de typing
            if (searchTerm.length > 0) {
                stopSearchTypingAnimation();
            } else {
                resumeSearchTypingAnimation();
            }
        });
        
        searchInput.addEventListener('focus', function(e) {
            stopSearchTypingAnimation();
            const searchTerm = e.target.value.trim();
            if (searchTerm.length >= 2) {
                const results = searchProducts(searchTerm);
                displaySearchResults(results);
                if (results.length > 0) {
                    fadeOutBackground();
                }
            }
        });
        
        searchInput.addEventListener('blur', function() {
            hideSearchResults();
            fadeInBackground();
            if (searchInput.value.trim() === '') {
                resumeSearchTypingAnimation();
            }
        });
        
        searchInput.addEventListener('keydown', function(e) {
            if (e.key === 'Escape') {
                searchInput.blur();
                hideSearchResults();
                fadeInBackground();
                if (searchInput.value.trim() === '') {
                    resumeSearchTypingAnimation();
                }
            } else if (e.key === 'Enter') {
                const results = searchProducts(searchInput.value.trim());
                if (results.length > 0) {
                    navigateToSection(results[0].section);
                }
                fadeInBackground();
            }
        });
        
        // Iniciar animación después de que se carguen los productos
        setTimeout(() => {
            if (allProducts && allProducts.length > 0 && searchInput.value.trim() === '') {
                startSearchTypingAnimation();
            }
        }, 2000); // Esperar 2 segundos después de la carga
    }
    
    // Manejar visibilidad de la página para controlar animación
    document.addEventListener('visibilitychange', function() {
        isPageVisible = !document.hidden;
        
        if (document.hidden) {
            // Página oculta - detener animación
            typingAnimationEnabled = false;
            if (typingInterval) {
                clearInterval(typingInterval);
                typingInterval = null;
            }
        } else {
            // Página visible - reanudar animación si es apropiado
            typingAnimationEnabled = true;
            const searchInput = document.getElementById('searchInput');
            if (searchInput && searchInput.value.trim() === '' && !isUserTyping) {
                setTimeout(() => {
                    if (isPageVisible && typingAnimationEnabled && !isUserTyping) {
                        startSearchTypingAnimation();
                    }
                }, 1000);
            }
        }
    });
    
    // Manejar cambio de foco de la ventana
    window.addEventListener('focus', function() {
        isPageVisible = true;
        typingAnimationEnabled = true;
        const searchInput = document.getElementById('searchInput');
        if (searchInput && searchInput.value.trim() === '' && !isUserTyping) {
            setTimeout(() => {
                if (isPageVisible && typingAnimationEnabled && !isUserTyping) {
                    startSearchTypingAnimation();
                }
            }, 1000);
        }
    });
    
    window.addEventListener('blur', function() {
        isPageVisible = false;
        typingAnimationEnabled = false;
        if (typingInterval) {
            clearInterval(typingInterval);
            typingInterval = null;
        }
    });
    
    document.addEventListener('click', function(event) {
        const searchContainer = document.querySelector('.search-container');
        const dropdown = document.getElementById('dropdownMenu');
        const button = event.target.closest('button');
        
        if (searchContainer && !searchContainer.contains(event.target)) {
            hideSearchResults();
            fadeInBackground();
        }
        
        if (!button || button.getAttribute('onclick') !== 'toggleMenu()') {
            closeMenu();
        }
    });
}

// Navbar sticky
function setupStickyNavbar() {
    const navbar = document.querySelector('.navbar');
    const header = document.querySelector('.header-container');
    const navbarSpacer = document.getElementById('navbarSpacer');
    
    if (navbar && header && navbarSpacer) {
        const navbarOffset = header.offsetTop + header.offsetHeight;
        
        function handleStickyNavbar() {
            if (window.pageYOffset >= navbarOffset) {
                navbar.classList.add('navbar-sticky');
                navbarSpacer.classList.add('active');
            } else {
                navbar.classList.remove('navbar-sticky');
                navbarSpacer.classList.remove('active');
            }
        }
        
        window.addEventListener('scroll', handleStickyNavbar);
        handleStickyNavbar();
    }
}

// Modales
function openProductModal(name, price, imageUrl) {
    currentProduct = { name, price, image: imageUrl };
    
    const modal = document.getElementById('productModal');
    const modalImage = document.getElementById('modalImage');
    const modalTitle = document.getElementById('modalTitle');
    const modalPrice = document.getElementById('modalPrice');
    const modalDescription = document.getElementById('modalDescription');
    const ingredientsList = document.getElementById('ingredientsList');
    
    modalImage.style.backgroundImage = `url(${imageUrl})`;
    modalTitle.textContent = name;
    
    // Resetear cantidad a 1
    const quantityInput = document.getElementById('modalQuantity');
    
    if (quantityInput) {
        quantityInput.value = 1;
    }
    
    const details = productDetails[name];
    const normalizedToppings = normalizeToppings((details && details.toppings) || []);
    const fallbackProduct = allProducts.find(product => product && product.name === name);

    const modalProduct = fallbackProduct || { price: price, price_original: null, promo_label: null };
    modalPrice.innerHTML = renderModalPriceHTML(modalProduct, price);

    const isCombo = !!(details && details.is_combo);
    currentProduct = {
        name,
        price,
        image: imageUrl,
        product_id: isCombo ? null : ((details && details.product_id) || (fallbackProduct && fallbackProduct.id) || null),
        combo_id: (details && details.combo_id) || null,
        is_combo: isCombo,
        combo_productos: (details && details.productos_ids) || [],
        toppings_disponibles: isCombo ? [] : normalizedToppings
    };
    if (details) {
        modalDescription.textContent = details.description || "";
        modalDescription.style.display = details.description ? 'block' : 'none';
        
        ingredientsList.innerHTML = '';
        
        // Verificar si se deben mostrar ingredientes
        const mostrarIngredientes = details.mostrar_ingredientes !== false;
        
        if (mostrarIngredientes && details.ingredients && details.ingredients.length > 0) {
            const fragment = document.createDocumentFragment();
            
            details.ingredients.forEach(ingredient => {
                if (!ingredient.trim()) return;
                
                const ingredientDiv = document.createElement('div');
                ingredientDiv.className = 'ingredient-item';
                ingredientDiv.textContent = ingredient.trim();
                
                fragment.appendChild(ingredientDiv);
            });
            
            ingredientsList.appendChild(fragment);
            document.getElementById('modalIngredients').style.display = 'block';
            
            // Mostrar también el título de ingredientes
            const ingredientsTitle = document.querySelector('.modal-ingredients-title');
            if (ingredientsTitle) ingredientsTitle.style.display = 'block';
        } else {
            document.getElementById('modalIngredients').style.display = 'none';
            // Ocultar también el título de ingredientes
            const ingredientsTitle = document.querySelector('.modal-ingredients-title');
            if (ingredientsTitle) ingredientsTitle.style.display = 'none';
        }
    } else {
        modalDescription.textContent = "Información de este producto no disponible.";
        modalDescription.style.display = 'block';
        document.getElementById('modalIngredients').style.display = 'none';
        const ingredientsTitle = document.querySelector('.modal-ingredients-title');
        if (ingredientsTitle) ingredientsTitle.style.display = 'none';
    }
    
    const toppingsTitle = document.getElementById('modalToppingsTitle');
    const toppingsSection = document.getElementById('modalToppingsSection');
    const toppingsList = document.getElementById('toppingsList');

    if (toppingsSection && toppingsList) {
        toppingsList.innerHTML = '';

        if (normalizedToppings.length > 0) {
            const fragment = document.createDocumentFragment();

            normalizedToppings.forEach((top, index) => {
                const topRow = document.createElement('div');
                topRow.className = 'ingredient-item';
                topRow.style.display = 'flex';
                topRow.style.alignItems = 'center';
                topRow.style.justifyContent = 'space-between';
                topRow.style.gap = '10px';
                topRow.style.width = '100%';

                const topPrice = top.incluido_en_precio
                    ? 'Incluido'
                    : `+ ${formatPrice(top.precio_extra)}`;

                const label = document.createElement('span');
                label.textContent = `${top.nombre} (${topPrice})`;
                label.style.flex = '1';

                const controls = document.createElement('div');
                controls.style.display = 'flex';
                controls.style.alignItems = 'center';
                controls.style.justifyContent = 'center';
                controls.style.gap = '6px';

                const qtyInputId = `modalTopQty-${index}`;

                const minusBtn = document.createElement('button');
                minusBtn.type = 'button';
                minusBtn.className = 'modal-quantity-btn minus';
                minusBtn.style.width = '28px';
                minusBtn.style.height = '28px';
                minusBtn.innerHTML = '<i class="bi bi-dash"></i>';
                minusBtn.onclick = () => updateToppingQuantityControl(qtyInputId, -1);

                const qtyInput = document.createElement('input');
                qtyInput.type = 'number';
                qtyInput.id = qtyInputId;
                qtyInput.className = 'modal-topping-quantity';
                qtyInput.value = '0';
                qtyInput.min = '0';
                qtyInput.max = '20';
                qtyInput.readOnly = true;
                qtyInput.dataset.toppingId = top.topping_id || '';
                qtyInput.dataset.toppingName = top.nombre;
                qtyInput.dataset.toppingPrice = String(top.precio_extra || 0);
                qtyInput.dataset.toppingIncluded = top.incluido_en_precio ? 'true' : 'false';
                qtyInput.style.width = '34px';
                qtyInput.style.height = '28px';
                qtyInput.style.textAlign = 'center';
                qtyInput.style.padding = '0';
                qtyInput.style.margin = '0';
                qtyInput.style.lineHeight = '28px';
                qtyInput.style.border = 'none';
                qtyInput.style.background = 'transparent';
                qtyInput.style.fontWeight = '700';
                qtyInput.style.color = 'inherit';

                const plusBtn = document.createElement('button');
                plusBtn.type = 'button';
                plusBtn.className = 'modal-quantity-btn plus';
                plusBtn.style.width = '28px';
                plusBtn.style.height = '28px';
                plusBtn.innerHTML = '<i class="bi bi-plus"></i>';
                plusBtn.onclick = () => updateToppingQuantityControl(qtyInputId, 1);

                controls.appendChild(minusBtn);
                controls.appendChild(qtyInput);
                controls.appendChild(plusBtn);

                topRow.appendChild(label);
                topRow.appendChild(controls);
                fragment.appendChild(topRow);
            });

            toppingsList.appendChild(fragment);
            if (toppingsTitle) toppingsTitle.style.display = 'block';
            toppingsSection.style.display = 'block';
        } else {
            if (toppingsTitle) toppingsTitle.style.display = 'none';
            toppingsSection.style.display = 'none';
        }
    }

    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
}

function closeProductModal() {
    const modal = document.getElementById('productModal');
    modal.classList.remove('active');
    
    document.body.style.overflow = 'auto';
    document.documentElement.style.overflow = 'auto';
    
    setTimeout(() => {
        const otherActiveModals = document.querySelectorAll('.modal-overlay.active, .modal-overlay[style*="display: flex"]');
        if (otherActiveModals.length === 0) {
            forceRestoreBodyScroll();
        }
    }, 100);
    
    currentProduct = null;
}

function closeCartModal() {
    closeUnifiedModal();
}

// Carrito
function areDataLoaded() {
    return productDatabase && 
           allProducts && 
           Object.keys(productDatabase).length > 0 && 
           allProducts.length > 0;
}

function showLoadingMessage() {
    const mainContainer = document.querySelector('.main-container > div');
    const navbarSpacer = document.getElementById('navbarSpacer') || document.querySelector('.navbar');
    
    if (mainContainer && navbarSpacer) {
        const loadingDiv = document.createElement('div');
        loadingDiv.id = 'loadingMessage';
        loadingDiv.className = 'loading-message';
        loadingDiv.innerHTML = `
            <div class="loading-spinner"></div>
            <p>Cargando productos desde la base de datos...</p>
        `;
        
        const insertAfter = navbarSpacer.nextElementSibling || navbarSpacer;
        mainContainer.insertBefore(loadingDiv, insertAfter);
    }
}

function hideLoadingMessage() {
    const loadingMessage = document.getElementById('loadingMessage');
    if (loadingMessage) {
        loadingMessage.remove();
    }
}

function showErrorMessage(message) {
    const mainContainer = document.querySelector('.main-container > div');
    const navbarSpacer = document.getElementById('navbarSpacer') || document.querySelector('.navbar');
    
    if (mainContainer && navbarSpacer) {
        const errorDiv = document.createElement('div');
        errorDiv.id = 'errorMessage';
        errorDiv.className = 'error-message';
        errorDiv.innerHTML = `
            <div class="error-content">
                <div class="error-icon">⚠️</div>
                <h3>Error de Conexión</h3>
                <p>${message}</p>
                <button onclick="location.reload()" class="error-retry-btn">
                    Reintentar
                </button>
            </div>
        `;
        
        const insertAfter = navbarSpacer.nextElementSibling || navbarSpacer;
        mainContainer.insertBefore(errorDiv, insertAfter);
    }
}

function saveCartToStorage() {
    try {
        const cartData = {
            data: cart,
            timestamp: Date.now(),
            businessId: window.SELECTED_BUSINESS_ID || 'default'
        };
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartData));
    } catch (error) {
        throw error;
    }
}

function loadCartFromStorage() {
    try {
        const savedCart = localStorage.getItem(CART_STORAGE_KEY);
        if (savedCart) {
            const cartData = JSON.parse(savedCart);
            
            // Verificar si los datos tienen el nuevo formato con timestamp
            if (cartData && typeof cartData === 'object' && cartData.data) {
                const currentTime = Date.now();
                const twoHoursInMs = 2 * 60 * 60 * 1000; // 2 horas en milisegundos
                const currentBusinessId = window.SELECTED_BUSINESS_ID || 'default';
                
                // Verificar si el carrito no ha expirado y es del mismo negocio
                if (
                    cartData.timestamp && 
                    (currentTime - cartData.timestamp) < twoHoursInMs &&
                    cartData.businessId === currentBusinessId
                ) {
                    cart = cartData.data || [];
                } else {
                    // Carrito expirado o de otro negocio, limpiar
                    cart = [];
                    clearCartFromStorage();
                }
            } else {
                // Formato anterior, migrar y limpiar por seguridad
                cart = [];
                clearCartFromStorage();
            }
            updateCartCount();
        }
    } catch (error) {
        cart = [];
    }
}

function saveCompletedOrdersToStorage() {
    try {
        const ordersData = {
            data: completedOrders,
            timestamp: Date.now(),
            businessId: window.SELECTED_BUSINESS_ID || 'default'
        };
        localStorage.setItem(COMPLETED_ORDERS_STORAGE_KEY, JSON.stringify(ordersData));
    } catch (error) {
        // Error silencioso
    }
}

function loadCompletedOrdersFromStorage() {
    try {
        const savedOrders = localStorage.getItem(COMPLETED_ORDERS_STORAGE_KEY);
        if (savedOrders) {
            const ordersData = JSON.parse(savedOrders);
            
            // Verificar si los datos tienen el nuevo formato con timestamp
            if (ordersData && typeof ordersData === 'object' && ordersData.data) {
                const currentTime = Date.now();
                const twoHoursInMs = 2 * 60 * 60 * 1000; // 2 horas en milisegundos
                const currentBusinessId = window.SELECTED_BUSINESS_ID || 'default';
                
                // Verificar si los pedidos no han expirado y son del mismo negocio
                if (
                    ordersData.timestamp && 
                    (currentTime - ordersData.timestamp) < twoHoursInMs &&
                    ordersData.businessId === currentBusinessId
                ) {
                    completedOrders = ordersData.data || [];
                } else {
                    // Pedidos expirados o de otro negocio, limpiar
                    completedOrders = [];
                    clearCompletedOrdersFromStorage();
                }
            } else {
                // Formato anterior, migrar y limpiar por seguridad
                completedOrders = [];
                clearCompletedOrdersFromStorage();
            }
            updateOrdersCount();
        }
    } catch (error) {
        completedOrders = [];
    }
}

function clearCartFromStorage() {
    try {
        localStorage.removeItem(CART_STORAGE_KEY);
    } catch (error) {
        // Error silencioso
    }
}

function clearCompletedOrdersFromStorage() {
    try {
        localStorage.removeItem(COMPLETED_ORDERS_STORAGE_KEY);
    } catch (error) {
        // Error silencioso
    }
}

// Función para actualizar cantidad en el modal de producto
function updateModalQuantity(change) {
    const quantityInput = document.getElementById('modalQuantity');
    
    if (!quantityInput) return;
    
    let currentQuantity = parseInt(quantityInput.value) || 1;
    currentQuantity += change;
    
    // Limitar entre 1 y 99
    currentQuantity = Math.max(1, Math.min(99, currentQuantity));
    
    quantityInput.value = currentQuantity;
    
    // Agregar efecto visual al botón presionado
    const button = change > 0 ? 
        document.querySelector('.modal-quantity-btn.plus') : 
        document.querySelector('.modal-quantity-btn.minus');
    
    if (button) {
        button.style.transform = 'scale(0.9)';
        setTimeout(() => {
            button.style.transform = '';
        }, 150);
    }
}

function addToCart() {
    if (!currentProduct) return;

    const quantityInput = document.getElementById('modalQuantity');
    const selectedQuantity = parseInt(quantityInput?.value) || 1;
    const selectedToppings = currentProduct.is_combo ? [] : getSelectedToppingsFromModal();
    const toppingsExtra = currentProduct.is_combo ? 0 : calculateToppingsExtra(selectedToppings);

    const basePrice = parsePrice(currentProduct.price);
    const unitPrice = basePrice + toppingsExtra;
    const signature = toppingsSignature(selectedToppings);

    const existingItem = cart.find(item =>
        item.name === currentProduct.name &&
        !item.notes &&
        (item.product_id || null) === (currentProduct.product_id || null) &&
        (item.combo_id || null) === (currentProduct.combo_id || null) &&
        !!item.is_combo === !!currentProduct.is_combo &&
        toppingsSignature(item.toppings || []) === signature
    );

    if (existingItem) {
        existingItem.quantity += selectedQuantity;
    } else {
        const newId = Date.now() + Math.random();
        cart.push({
            name: currentProduct.name,
            product_id: currentProduct.product_id || null,
            combo_id: currentProduct.combo_id || null,
            is_combo: !!currentProduct.is_combo,
            combo_productos: currentProduct.combo_productos || [],
            price: unitPrice,
            base_price: basePrice,
            image: currentProduct.image,
            quantity: selectedQuantity,
            notes: '',
            toppings: selectedToppings,
            id: newId
        });
    }

    saveCartToStorage();
    updateCartCount();

    const quantityText = selectedQuantity > 1 ? ` (${selectedQuantity})` : '';
    const toppingsCount = selectedToppings.reduce((sum, top) => sum + Math.max(1, Number(top.cantidad || 1)), 0);
    const toppingsText = toppingsCount > 0 ? ` + ${toppingsCount} topping(s)` : '';
    showNotification(`¡${currentProduct.name}${quantityText}${toppingsText} agregado al carrito!`);
    closeProductModal();
}

function updateCartCount() {
    const navCartCount = document.getElementById('navCartCount');
    const headerCartCount = document.getElementById('headerCartCount');
    const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
    
    if (navCartCount) {
        navCartCount.textContent = totalItems;
        navCartCount.style.display = totalItems > 0 ? 'flex' : 'none';
        navCartCount.style.transform = 'scale(1.2)';
        setTimeout(() => {
            navCartCount.style.transform = 'scale(1)';
        }, 200);
    }
    
    if (headerCartCount) {
        headerCartCount.textContent = totalItems;
    }
    
    updateTabCounts();
}

function updateOrdersCount() {
    updateTabCounts();
}

function openUnifiedModal(activeTab = 'cart') {
    const unifiedModal = document.getElementById('unifiedModal');
    if (unifiedModal) {
        unifiedModal.classList.add('active');
        document.body.style.overflow = 'hidden';
        document.documentElement.style.overflow = 'hidden';
        
        switchTab(activeTab);
        updateCartDisplay();
        updateOrdersDisplay();
        updateTabCounts();
    }
}

function closeUnifiedModal() {
    const unifiedModal = document.getElementById('unifiedModal');
    if (unifiedModal) {
        unifiedModal.classList.remove('active');
        document.body.style.overflow = 'auto';
        document.documentElement.style.overflow = 'auto';
        
        hideCustomerForm();
        
        setTimeout(() => {
            const otherActiveModals = document.querySelectorAll('.modal-overlay.active, .modal-overlay[style*="display: flex"]');
            if (otherActiveModals.length === 0) {
                forceRestoreBodyScroll();
            }
        }, 100);
    }
}

function switchTab(tabName) {
    // Remover clases activas de ambos sistemas (legacy y nuevo)
    document.querySelectorAll('.unified-tab').forEach(tab => tab.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.modal-section').forEach(section => section.classList.remove('active'));
    
    if (tabName === 'cart') {
        const cartTab = document.getElementById('cartTab');
        if (cartTab) cartTab.classList.add('active');
        document.getElementById('cartSection').classList.add('active');
    } else if (tabName === 'orders') {
        const ordersTab = document.getElementById('ordersTab');
        if (ordersTab) ordersTab.classList.add('active');
        document.getElementById('ordersSection').classList.add('active');
    }
}

function updateTabCounts() {
    const cartCount = document.getElementById('cartCount');
    if (cartCount) {
        const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
        cartCount.textContent = totalItems;
    }
}

function updateCartDisplay() {
    const cartItems = document.getElementById('cartItems');
    const totalAmount = document.getElementById('totalAmount');
    const proceedBtn = document.getElementById('proceedToOrderBtn');
    
    if (!cartItems || !totalAmount) return;
    
    if (cart.length === 0) {
        cartItems.innerHTML = `
            <div class="empty-cart">
                <p>Tu carrito está vacío</p>
                <span>😋</span>
            </div>
        `;
        totalAmount.textContent = '0';
        proceedBtn.style.display = 'none';
        return;
    }
    
    let cartHTML = '';
    let total = 0;
    
    cart.forEach(item => {
        const itemTotal = item.price * item.quantity;
        total += itemTotal;
        
        const notesHTML = item.notes && item.notes.trim() 
            ? `<p class="cart-item-notes">${item.notes}</p>`
            : '';

        const toppingsHTML = item.toppings && item.toppings.length > 0
            ? `<p class="cart-item-notes">Toppings: ${formatToppingsText(item.toppings)}</p>`
            : '';
        
        const noteButtonText = item.notes && item.notes.trim() 
            ? '<i class="bi bi-pencil"></i> Editar Nota'
            : '<i class="bi bi-plus"></i> Agregar Nota';
        const noteButtonClass = item.notes && item.notes.trim() 
            ? 'add-note-btn has-note'
            : 'add-note-btn';
        
        cartHTML += `
            <div class="cart-item" data-id="${item.id}">
                <div class="cart-item-header">
                    <div class="cart-item-image">
                        <img src="${item.image}" alt="${item.name}" onerror="this.src='data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHZpZXdCb3g9IjAgMCA0MCA0MCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjQwIiBoZWlnaHQ9IjQwIiBmaWxsPSIjZjVmNWY1Ii8+CjxwYXRoIGQ9Ik0yMCAxNEM3LjMzMzMzIDE0IDcuMzMzMzMgMjYgMjAgMjZDMzIuNjY2NyAyNiAzMi42NjY3IDE0IDIwIDE0WiIgZmlsbD0iIzk5OTk5OSIvPgo8L3N2Zz4K'">
                    </div>
                    <div class="cart-item-details">
                        <h4>${item.name}</h4>
                        <p class="cart-item-price">${formatPrice(item.price)}</p>
                        ${notesHTML}
                        ${toppingsHTML}
                        <button class="${noteButtonClass}" onclick="openEditNotesModal(${item.id})">
                            ${noteButtonText}
                        </button>
                    </div>
                    <button class="remove-item-btn" onclick="removeFromCart(${item.id})" title="Eliminar producto">
                        <i class="bi bi-trash"></i>
                    </button>
                </div>
                <div class="cart-item-footer">
                    <div class="cart-item-controls">
                        <button class="quantity-btn minus" onclick="updateQuantity(${item.id}, -1)" title="Disminuir cantidad"><i class="bi bi-dash"></i></button>
                        <span class="quantity">${item.quantity}</span>
                        <button class="quantity-btn plus" onclick="updateQuantity(${item.id}, 1)" title="Aumentar cantidad"><i class="bi bi-plus-lg"></i></button>
                    </div>
                    <div class="cart-item-total">
                        <div class="subtotal-container">
                            <span class="subtotal-label">Subtotal</span>
                            <span class="subtotal-amount">${formatPrice(itemTotal)}</span>
                        </div>
                    </div>
                </div>
            </div>
        `;
    });
    
    cartItems.innerHTML = cartHTML;
    totalAmount.textContent = formatPrice(total).replace(' Gs', '');
    proceedBtn.style.display = cart.length > 0 ? 'block' : 'none';
}

function updateOrdersDisplay() {
    const ordersItems = document.getElementById('ordersItems');
    
    if (!ordersItems) return;
    
    if (completedOrders.length === 0) {
        ordersItems.innerHTML = `
            <div class="empty-orders">
                <p>No tienes pedidos realizados</p>
                <span>📋</span>
            </div>
        `;
        return;
    }
    
    let ordersHTML = '';
    
    completedOrders.forEach((order, index) => {
        const orderDate = new Date(order.fecha);
        const formattedDate = orderDate.toLocaleDateString('es-PY', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        
        ordersHTML += `
            <div class="order-completed-item" data-order-id="${index}">
                <div class="order-header">
                    <div class="order-info">
                        <h4>Pedido #${order.codigo || (index + 1)}</h4>
                        <p class="order-date">${formattedDate}</p>
                        <p class="order-customer">Mesa: ${order.cliente.mesa} - ${order.cliente.nombre}</p>
                    </div>
                    <div class="order-total-section">
                        <span class="order-total">${formatPrice(order.total)}</span>
                        <button class="toggle-details-btn" onclick="verDetallesPedido(${index})" title="Ver detalles completos">
                            <i class="bi bi-info-circle" style="font-size: 24px;"></i>
                        </button>
                    </div>
                </div>
            </div>
        `;
    });
    
    ordersItems.innerHTML = ordersHTML;
}

function updateQuantity(itemId, change) {
    const item = cart.find(item => item.id === itemId);
    if (!item) return;
    
    const oldQuantity = item.quantity;
    item.quantity += change;
    
    if (item.quantity <= 0) {
        removeFromCart(itemId);
    } else {
        saveCartToStorage();
        updateCartDisplay();
        updateCartCount();
        
        const changeType = change > 0 ? 'aumentado' : 'disminuido';
        const icon = change > 0 ? '➕' : '➖';
        showNotification(`${icon} ${item.name} ${changeType} (${item.quantity})`);
        
        const cartItemElement = document.querySelector(`[data-id="${itemId}"]`);
        if (cartItemElement) {
            const button = change > 0 ? 
                cartItemElement.querySelector('.quantity-btn.plus') : 
                cartItemElement.querySelector('.quantity-btn.minus');
            
            if (button) {
                button.style.transform = 'scale(0.8)';
                setTimeout(() => {
                    button.style.transform = '';
                }, 150);
            }
        }
    }
}

function removeFromCart(itemId) {
    const item = cart.find(item => item.id === itemId);
    const itemName = item ? item.name : 'Producto';
    
    const cartItemElement = document.querySelector(`[data-id="${itemId}"]`);
    if (cartItemElement) {
        cartItemElement.style.transition = 'all 0.3s ease';
        cartItemElement.style.transform = 'translateX(100%)';
        cartItemElement.style.opacity = '0';
        
        setTimeout(() => {
            cart = cart.filter(item => item.id !== itemId);
            saveCartToStorage();
            updateCartDisplay();
            updateCartCount();
            
            if (cart.length === 0) {
                hideCustomerForm();
            }
            
            showNotification(`🗑️ ${itemName} eliminado del carrito`);
        }, 300);
    } else {
        cart = cart.filter(item => item.id !== itemId);
        saveCartToStorage();
        updateCartDisplay();
        updateCartCount();
        
        if (cart.length === 0) {
            hideCustomerForm();
        }
        
        showNotification(`🗑️ ${itemName} eliminado del carrito`);
    }
}

function clearCart() {
    if (cart.length === 0) return;
    
    if (confirm('¿Estás seguro de que quieres vaciar el carrito?')) {
        cart = [];
        clearCartFromStorage();
        updateCartDisplay();
        updateCartCount();
        hideCustomerForm();
    }
}

function proceedToOrder() {
    if (cart.length === 0) {
        showNotification('Tu carrito está vacío');
        return;
    }
    
    showCustomerForm();
}

function showCustomerForm() {
    const customerForm = document.getElementById('customerForm');
    const proceedBtn = document.getElementById('proceedToOrderBtn');
    const submitBtn = document.getElementById('submitOrderBtn');
    
    if (customerForm && proceedBtn && submitBtn) {
        customerForm.style.display = 'block';
        proceedBtn.style.display = 'none';
        submitBtn.style.display = 'block';
        applySavedCustomerProfile();
        
        customerForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
}

function hideCustomerForm() {
    const customerForm = document.getElementById('customerForm');
    const proceedBtn = document.getElementById('proceedToOrderBtn');
    const submitBtn = document.getElementById('submitOrderBtn');
    
    if (customerForm && proceedBtn && submitBtn) {
        customerForm.style.display = 'none';
        proceedBtn.style.display = cart.length > 0 ? 'block' : 'none';
        submitBtn.style.display = 'none';
        
        document.getElementById('customerName').value = '';
        document.getElementById('tableNumber').value = '';
        document.getElementById('paymentMethod').value = '';
    }
}

function submitOrder() {
    if (cart.length === 0) {
        showNotification('Tu carrito está vacío');
        return;
    }
    
    const customerName = document.getElementById('customerName').value.trim();
    const tipoPedidoValue = document.getElementById('tipoPedido').value;
    const paymentMethodId = document.getElementById('paymentMethod') ? document.getElementById('paymentMethod').value : '';
    const tableNumberInput = document.getElementById('tableNumber');
    
    if (!customerName || !tipoPedidoValue) {
        showNotification('Por favor, completa todos los campos basicos');
        return;
    }
    
    let tableNumber = tableNumberInput ? tableNumberInput.value.trim() : '';
    let origenId = null;
    let tipoPedido = 'recoger'; // Default
    let origenSeleccionado = null;
    
    // Validar segun la seleccion
    if (tipoPedidoValue === 'mesa') {
        // Selecciono "Tengo Mesa"
        if (!tableNumber) {
            showNotification('Por favor, ingresa tu mesa o codigo de mesa');
            return;
        }
        
        tableNumber = normalizarCodigoMesa(tableNumber);
        
        // Validar que la mesa existe en el local
        if (!validarMesaAntesDeEnviar(tableNumber)) {
            return;
        }
        
        tipoPedido = 'mesa';
    } else if (tipoPedidoValue.startsWith('origen_')) {
        // Selecciono un origen (Delivery, Para Llevar, etc.)
        origenId = tipoPedidoValue.replace('origen_', '');
        origenSeleccionado = obtenerOrigenSeleccionado(tipoPedidoValue);
        
        // Obtener el tipo del origen para el pedido
        if (origenSeleccionado) {
            // Mapear tipo de origen a tipo de pedido
            if (origenSeleccionado.tipo === 'delivery') {
                tipoPedido = 'domicilio';
            } else if (origenSeleccionado.tipo === 'para_llevar' || origenSeleccionado.tipo === 'pick_up') {
                tipoPedido = 'recoger';
            } else if (origenSeleccionado.tipo === 'barra') {
                tipoPedido = 'barra';
            } else {
                tipoPedido = 'recoger';
            }
        }

        const mesaEsOpcional = origenPermiteMesaOpcional(origenSeleccionado);
        if (!mesaEsOpcional) {
            if (!tableNumber) {
                showNotification('Debes ingresar el numero de mesa para este tipo de pedido');
                return;
            }

            tableNumber = normalizarCodigoMesa(tableNumber);
            if (!validarMesaAntesDeEnviar(tableNumber)) {
                return;
            }
        } else if (tableNumber) {
            tableNumber = normalizarCodigoMesa(tableNumber);
            if (!validarMesaAntesDeEnviar(tableNumber)) {
                return;
            }
        } else {
            tableNumber = null;
        }
    }
    
    const order = {
        cliente: {
            nombre: customerName,
            telefono: 'No especificado',
            mesa: tableNumber || null
        },
        origen_id: origenId ? parseInt(origenId) : null,
        tipo_pedido: tipoPedido,
        productos: cart.map(item => ({
            producto_id: item.product_id || null,
            combo_id: item.combo_id || null,
            is_combo: !!item.is_combo,
            nombre: item.name,
            precio: item.price,
            cantidad: item.quantity,
            total: item.price * item.quantity,
            toppings: item.toppings || [],
            notas: item.notes || '',
            notas_enviadas: buildItemNotes(item)
        })),
        total: cart.reduce((sum, item) => sum + (item.price * item.quantity), 0),
        metodo_pago_id: paymentMethodId ? parseInt(paymentMethodId) : null,
        metodo_pago_nombre: metodoPagoSeleccionado ? metodoPagoSeleccionado.nombre : 'No especificado',
        fecha: new Date().toISOString()
    };
    
    const orderSummary = generateOrderSummary(order);
    showOrderConfirmationDialog(order, orderSummary, customerName, tableNumber);
}


function generateOrderSummary(order) {
    let summary = `Cliente: ${order.cliente.nombre}\n`;
    if (order.cliente.mesa) {
        summary += `Mesa: ${order.cliente.mesa || 'N/A'}\n`;
    }
    if (order.tipo_pedido) {
        summary += `Tipo: ${order.tipo_pedido}\n`;
    }
    summary += `\nProductos:\n`;
    
    order.productos.forEach(producto => {
        summary += `• ${producto.nombre} x${producto.cantidad} - ${formatPrice(producto.total)}`;
        if (producto.toppings && producto.toppings.length > 0) {
            summary += `\n  + Toppings: ${formatToppingsText(producto.toppings)}`;
        }
        if (producto.notas && producto.notas.trim()) {
            summary += `\n  📝 ${producto.notas}`;
        }
        summary += `\n`;
    });
    
    summary += `\nTotal: ${formatPrice(order.total)}`;
    
    return summary;
}

function showOrderConfirmationDialog(order, orderSummary, customerName, tableNumber) {
    const modalHTML = `
        <div id="confirmOrderModal" class="confirm-order-modal">
            <div class="confirm-order-modal-content">
                <h3 class="confirm-order-title">Confirmar Pedido</h3>
                
                <div class="confirm-order-summary">
                    <pre class="confirm-order-text">${orderSummary}</pre>
                </div>
                
                <div class="confirm-order-buttons">
                    <button id="cancelOrderBtn" class="confirm-order-btn cancel-btn">
                        Cancelar
                    </button>
                    <button id="confirmOrderBtn" class="confirm-order-btn confirm-btn">
                        Enviar Pedido
                    </button>
                </div>
            </div>
        </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    setupConfirmOrderModalEvents(order, customerName, tableNumber);
    document.body.style.overflow = 'hidden';
}

function setupConfirmOrderModalEvents(order, customerName, tableNumber) {
    const modal = document.getElementById('confirmOrderModal');
    const cancelBtn = document.getElementById('cancelOrderBtn');
    const confirmBtn = document.getElementById('confirmOrderBtn');
    
    function closeConfirmModal() {
        modal.remove();
        document.body.style.overflow = 'auto';
    }
    
    cancelBtn.addEventListener('click', closeConfirmModal);
    
    confirmBtn.addEventListener('click', function() {
        closeConfirmModal();
        processOrderSubmission(order, customerName, tableNumber);
    });
    
    modal.addEventListener('click', function(event) {
        if (event.target === modal) {
            closeConfirmModal();
        }
    });
    
    const escapeHandler = function(event) {
        if (event.key === 'Escape') {
            closeConfirmModal();
            document.removeEventListener('keydown', escapeHandler);
        }
    };
    document.addEventListener('keydown', escapeHandler);
}

async function processOrderSubmission(order, customerName, tableNumber) {
    showNotification('Enviando pedido al servidor...');
    const customerProfile = {
        nombre: customerName || '',
        mesa: tableNumber || '',
        tipoPedido: document.getElementById('tipoPedido')?.value || '',
        paymentMethodId: document.getElementById('paymentMethod')?.value || ''
    };
    
    // Obtener el método de pago del select si no está en la variable global
    let metodoPagoParaGuardar = metodoPagoSeleccionado;
    if (!metodoPagoParaGuardar && order.metodo_pago_id) {
        const paymentMethodSelect = document.getElementById('paymentMethod');
        if (paymentMethodSelect) {
            const selectedOption = paymentMethodSelect.options[paymentMethodSelect.selectedIndex];
            if (selectedOption && selectedOption.value && selectedOption.dataset.metodo) {
                try {
                    metodoPagoParaGuardar = JSON.parse(selectedOption.dataset.metodo);
                } catch (error) {
                    metodoPagoParaGuardar = null;
                }
            }
        }
    }
    
    try {
        const response = await sendOrderToServer(order);
        showNotification('¡Pedido enviado exitosamente! 🎉');
        
        const completedOrder = {
            ...order,
            codigo: response.codigo || (completedOrders.length + 1),
            estado: 'enviado',
            metodo_pago_data: metodoPagoParaGuardar  // Guardar objeto completo del método de pago
        };
        completedOrders.push(completedOrder);
        saveCompletedOrdersToStorage();
        updateOrdersCount();
        
        // Actualizar metodoPagoSeleccionado para la confirmación si no estaba establecido
        if (!metodoPagoSeleccionado && metodoPagoParaGuardar) {
            metodoPagoSeleccionado = metodoPagoParaGuardar;
        }
        
        cart = [];
        clearCartFromStorage();
        updateCartCount();
        closeCartModal();
        saveCustomerProfileToStorage(customerProfile);
        
        setTimeout(() => {
            showOrderConfirmation(order, {
                nombre: customerName,
                telefono: 'No especificado',
                mesa: tableNumber
            }, response);
        }, 500);
    } catch (error) {
        showNotification('Error al enviar el pedido. Por favor, intenta nuevamente.');
    }
}

async function sendOrderToServer(order) {
    try {
        // Prioridad 1: Usar BUSINESS_DOMAIN si está disponible (es el dominio real del negocio en BD)
        // Prioridad 2: Usar SELECTED_CLIENT (nombre del cliente local)
        // Prioridad 3: Intentar obtener de la URL
        let clientName = window.BUSINESS_DOMAIN || window.SELECTED_CLIENT;
        
        
        // Si no existe la variable global o es inválida, intentar obtener de la URL
        if (!clientName || clientName === 'undefined' || clientName === 'null' || clientName === '') {
            const pathSegments = window.location.pathname.split('/').filter(Boolean);
            
            // En el servidor local, la ruta puede ser / o /dark_forest/ o similar
            // Buscar el nombre del cliente en los segmentos
            if (pathSegments.length > 0) {
                // Si el primer segmento no es 'api', usarlo como clientName
                if (pathSegments[0] !== 'api') {
                    clientName = pathSegments[0];
                } else if (pathSegments.length > 1) {
                    clientName = pathSegments[1];
                }
            }
        }
        
        
        if (!clientName || clientName === 'undefined' || clientName === 'null' || clientName === '') {
            throw new Error('No se pudo determinar el cliente');
        }
        
        // Intentar obtener el business_id de varias fuentes
        let businessId = window.SELECTED_BUSINESS_ID;
        if (!businessId) {
            // Intentar obtener de los parámetros de URL
            const urlParams = new URLSearchParams(window.location.search);
            businessId = urlParams.get('business_id');
        }
        
        // Agregar business_id al objeto order si está disponible
        if (businessId) {
            order.business_id = businessId;
        }
        
        const apiUrl = `/api/${clientName}/orders`;
        
        const payload = {
            ...order,
            productos: (order.productos || []).map(producto => ({
                ...producto,
                notas: producto.notas_enviadas || producto.notas || ''
            }))
        };

        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload)
        });
        
        if (!response.ok) {
            throw new Error(`Error HTTP: ${response.status} - ${response.statusText}`);
        }
        
        return await response.json();
    } catch (error) {
        console.error('Error al enviar pedido:', error);
        throw error;
    }
}

function showNotification(message) {
    const notification = document.createElement('div');
    notification.className = 'notification';
    
    // Crear el contenido de la notificación
    const messageSpan = document.createElement('span');
    messageSpan.textContent = message;
    
    // Crear el botón de cerrar
    const closeButton = document.createElement('button');
    closeButton.className = 'notification-close-btn';
    closeButton.innerHTML = '<i class="bi bi-x"></i>';
    
    // Función para cerrar la notificación
    const closeNotification = () => {
        notification.style.transform = 'translateX(100%)';
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 300);
    };
    
    closeButton.addEventListener('click', closeNotification);
    
    // Agregar elementos a la notificación
    notification.appendChild(messageSpan);
    notification.appendChild(closeButton);
    
    document.body.appendChild(notification);
    
    setTimeout(() => {
        notification.style.transform = 'translateX(0)';
    }, 100);
    
    // Auto-cerrar después de 5 segundos
    setTimeout(() => {
        closeNotification();
    }, 2000);
}

// Función para copiar al portapapeles
function copiarAlPortapapeles(texto, nombreCampo) {
    if (!texto) {
        showNotification('No hay nada que copiar');
        return;
    }
    
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(texto).then(() => {
            showNotification(`✓ ${nombreCampo} copiado`);
        }).catch(err => {
            copiarAlPortapapelesFallback(texto, nombreCampo);
        });
    } else {
        copiarAlPortapapelesFallback(texto, nombreCampo);
    }
}

function copiarAlPortapapelesFallback(texto, nombreCampo) {
    const textArea = document.createElement('textarea');
    textArea.value = texto;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    textArea.style.top = '-999999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    
    try {
        const successful = document.execCommand('copy');
        if (successful) {
            showNotification(`✓ ${nombreCampo} copiado`);
        } else {
            showNotification('No se pudo copiar');
        }
    } catch (err) {
        showNotification('No se pudo copiar');
    }
    
    document.body.removeChild(textArea);
}

function verDetallesPedido(orderIndex) {
    const order = completedOrders[orderIndex];
    if (!order) {
        return;
    }
    
    // Restaurar el método de pago seleccionado temporalmente
    const metodoPagoAnterior = metodoPagoSeleccionado;
    metodoPagoSeleccionado = order.metodo_pago_data || null;
    
    // Crear objeto serverResponse con el código del pedido
    const serverResponse = {
        codigo: order.codigo
    };
    
    // Abrir el modal completo de confirmación
    showOrderConfirmation(order, order.cliente, serverResponse);
    
    // Restaurar el método de pago anterior al cerrar el modal
    const originalClose = closeOrderConfirmation;
    window.closeOrderConfirmation = function() {
        originalClose();
        metodoPagoSeleccionado = metodoPagoAnterior;
        window.closeOrderConfirmation = originalClose;
    };
}

function showOrderConfirmation(orderData, customerData, serverResponse = null) {
    const modal = document.getElementById('orderConfirmationModal');
    const paymentInfoSection = document.getElementById('paymentInfoSection');
    const paymentInfoContent = document.getElementById('paymentInfoContent');
    const orderDetailsContent = document.getElementById('orderDetailsContent');
    const customerDetailsContent = document.getElementById('customerDetailsContent');
    const orderTotalContent = document.getElementById('orderTotalContent');
    
    // 1. DATOS PARA EL PAGO (PRIMERO)
    let paymentHTML = '';
    if (metodoPagoSeleccionado) {
        paymentHTML += `
            <div class="customer-info-row">
                <span class="info-label">Método:</span>
                <span class="info-value">${metodoPagoSeleccionado.nombre}</span>
            </div>
        `;
        
        if (metodoPagoSeleccionado.banco) {
            paymentHTML += `
                <div class="customer-info-row">
                    <span class="info-label">Banco:</span>
                    <span class="info-value">${metodoPagoSeleccionado.banco}</span>
                </div>
            `;
        }
        
        if (metodoPagoSeleccionado.titular_cuenta) {
            paymentHTML += `
                <div class="customer-info-row">
                    <span class="info-label">Titular:</span>
                    <span class="info-value">${metodoPagoSeleccionado.titular_cuenta}</span>
                </div>
            `;
        }
        
        if (metodoPagoSeleccionado.tipo_cuenta) {
            const tipoAlias = {
                telefono: 'Numero de Telefono',
                correo: 'Correo Electronico',
                cedula: 'Cedula',
                ruc: 'RUC',
                certificado_residencia: 'Certificado de Residencia',
                crc_no_residente: 'CRC No Residente'
            }[metodoPagoSeleccionado.tipo_cuenta] || String(metodoPagoSeleccionado.tipo_cuenta).replace(/_/g, ' ');

            paymentHTML += `
                <div class="customer-info-row">
                    <span class="info-label">Tipo de Alias:</span>
                    <span class="info-value">${tipoAlias}</span>
                </div>
            `;
        }

        if (metodoPagoSeleccionado.alias) {
            paymentHTML += `
                <div class="customer-info-row">
                    <span class="info-label">Dato del Alias:</span>
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <span class="info-value">${metodoPagoSeleccionado.alias}</span>
                        <button onclick="copiarAlPortapapeles('${metodoPagoSeleccionado.alias}', 'Dato del Alias')" 
                                style="background: rgba(255, 255, 255, 0.2); border: 1px solid #fff; cursor: pointer; padding: 4px 8px; border-radius: 6px; color: var(--primary); font-size: 12px; font-weight: 600;">
                            <i class="bi bi-clipboard" style="font-size: 14px;"></i> Copiar
                        </button>
                    </div>
                </div>
            `;
        }
        
        // Monto a abonar con botón de copiar
        if (orderData.total) {
            const montoFormateado = orderData.total.toLocaleString('de-DE');
            paymentHTML += `
                <div class="customer-info-row">
                    <span class="info-label">Monto:</span>
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <span class="info-value">${montoFormateado} Gs</span>
                        <button onclick="copiarAlPortapapeles('${orderData.total}', 'Monto')" 
                                style="background: rgba(255, 255, 255, 0.2); border: 1px solid #fff; cursor: pointer; padding: 4px 8px; border-radius: 6px; color: var(--primary); font-size: 12px; font-weight: 600;">
                            <i class="bi bi-clipboard" style="font-size: 14px;"></i> Copiar
                        </button>
                    </div>
                </div>
            `;
        }
        
        const instruccionFinal = metodoPagoSeleccionado.instrucciones || 'Acérquese a la caja para abonar su pedido';
        paymentHTML += `
            <div style="margin-top: 20px; padding: 18px; background: linear-gradient(135deg, rgba(255, 255, 255, 0.25) 0%, rgba(255, 255, 255, 0.15) 100%); border-radius: 12px; border: 2px solid #fff;">
                <p style="margin: 0; color: var(--primary); font-size: 16px; font-weight: 600; line-height: 1.6; text-align: center;">
                    <i class="bi bi-exclamation-triangle-fill" style="font-size: 20px; margin-right: 8px;"></i>${instruccionFinal}
                </p>
            </div>
        `;
        
        paymentInfoContent.innerHTML = paymentHTML;
        paymentInfoSection.style.display = 'block';
        
        // Agregar botón de WhatsApp si está configurado
        if (metodoPagoSeleccionado.whatsapp_numero) {
            const numero = String(metodoPagoSeleccionado.whatsapp_numero).replace(/\D/g, '');
            
            // Construir mensaje con detalles del pedido
            let mensaje = 'Hola,%20realic%C3%A9%20una%20transferencia%20y%20quiero%20enviar%20el%20comprobante.%0A%0A';
            
            // Código de pedido PRIMERO (si existe)
            if (serverResponse && serverResponse.codigo) {
                mensaje += '*C%C3%B3digo%20de%20pedido:%20%23' + serverResponse.codigo + '*%0A%0A';
            }
            
            mensaje += '*Datos%20del%20pedido:*%0A';
            mensaje += 'Nombre:%20' + encodeURIComponent(customerData.nombre) + '%0A';
            mensaje += 'Mesa:%20' + customerData.mesa + '%0A';
            mensaje += '%0A';
            
            mensaje += '*Productos:*%0A';
            orderData.productos.forEach(producto => {
                mensaje += '%E2%80%A2%20' + encodeURIComponent(producto.nombre) + '%20x' + producto.cantidad;
                mensaje += '%20-%20' + producto.total.toLocaleString('de-DE') + '%20Gs%0A';
            });
            
            mensaje += '%0A*Total:%20' + orderData.total.toLocaleString('de-DE') + '%20Gs*';
            
            const whatsappBtn = document.createElement('a');
            whatsappBtn.setAttribute('href', 'https://wa.me/' + numero + '?text=' + mensaje);
            whatsappBtn.setAttribute('target', '_blank');
            whatsappBtn.style.cssText = 'display: block; margin-top: 15px; padding: 15px; background: #25D366; color: white; text-decoration: none; border-radius: 10px; text-align: center; font-weight: 600; font-size: 15px;';
            whatsappBtn.innerHTML = '<i class="bi bi-whatsapp" style="font-size: 20px; margin-right: 8px;"></i>Enviar Comprobante por WhatsApp';

            if (typeof whatsappBtn.animate === 'function') {
                whatsappBtn.animate(
                    [
                        { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(37, 211, 102, 0.45)' },
                        { transform: 'scale(1.04)', boxShadow: '0 0 0 10px rgba(37, 211, 102, 0)' },
                        { transform: 'scale(1)', boxShadow: '0 0 0 0 rgba(37, 211, 102, 0)' }
                    ],
                    { duration: 1500, iterations: Infinity, easing: 'ease-in-out' }
                );
            }

            paymentInfoContent.appendChild(whatsappBtn);
        }
    } else if (orderData.metodo_pago_nombre && orderData.metodo_pago_nombre !== 'No especificado') {
        paymentHTML = `
            <div class="customer-info-row">
                <span class="info-label">Método:</span>
                <span class="info-value">${orderData.metodo_pago_nombre}</span>
            </div>
            <div style="margin-top: 20px; padding: 18px; background: linear-gradient(135deg, rgba(255, 255, 255, 0.25) 0%, rgba(255, 255, 255, 0.15) 100%); border-radius: 12px; border: 2px solid #fff;">
                <p style="margin: 0; color: var(--primary); font-size: 16px; font-weight: 600; text-align: center;">
                    <i class="bi bi-exclamation-triangle-fill" style="font-size: 20px; margin-right: 8px;"></i>Acérquese a la caja para abonar su pedido
                </p>
            </div>
        `;
        paymentInfoContent.innerHTML = paymentHTML;
        paymentInfoSection.style.display = 'block';
    } else {
        paymentInfoSection.style.display = 'none';
    }
    
    // 2. DETALLES DEL PEDIDO (SEGUNDO)
    let orderHTML = '';
    
    if (serverResponse && serverResponse.codigo) {
        orderHTML += `
            <div style="background: rgba(255, 255, 255, 0.15); padding: 12px; border-radius: 8px; margin-bottom: 15px; border: 1px solid rgba(255, 255, 255, 0.3);">
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span style="color: var(--primary); font-weight: 500;">Código de Pedido:</span>
                    <span style="color: var(--primary); font-weight: bold; font-size: 18px;">#${serverResponse.codigo}</span>
                </div>
            </div>
        `;
    }
    
    orderData.productos.forEach(producto => {
        orderHTML += `
            <div class="order-item">
                <div class="order-item-header">
                    <span class="item-name">${producto.nombre}</span>
                    <span class="item-quantity">x${producto.cantidad}</span>
                    <span class="item-price">${formatPrice(producto.total)}</span>
                </div>
                ${producto.toppings && producto.toppings.length > 0
                    ? `<div class="order-item-notes">➕ Toppings: ${formatToppingsText(producto.toppings)}</div>`
                    : ''
                }
                ${producto.notas && producto.notas.trim() 
                    ? `<div class="order-item-notes">📝 ${producto.notas}</div>`
                    : ''
                }
            </div>
        `;
    });
    orderDetailsContent.innerHTML = orderHTML;
    
    // 3. INFORMACIÓN DEL CLIENTE (TERCERO)
    const customerHTML = `
        <div class="customer-info-row">
            <span class="info-label">Nombre:</span>
            <span class="info-value">${customerData.nombre}</span>
        </div>
        <div class="customer-info-row">
            <span class="info-label">Mesa:</span>
            <span class="info-value">Mesa ${customerData.mesa}</span>
        </div>
    `;
    customerDetailsContent.innerHTML = customerHTML;
    
    orderTotalContent.innerHTML = formatPrice(orderData.total);
    
    modal.style.display = 'flex';
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    
    setTimeout(() => {
        modal.classList.add('show');
    }, 10);
}

function closeOrderConfirmation() {
    const modal = document.getElementById('orderConfirmationModal');
    
    if (!modal) {
        document.body.style.overflow = 'auto';
        return;
    }
    
    modal.classList.remove('show');
    
    setTimeout(() => {
        modal.style.display = 'none';
        modal.classList.remove('active');
        document.body.style.overflow = 'auto';
        document.documentElement.style.overflow = 'auto';
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.width = '';
    }, 300);
}

function forceRestoreBodyScroll() {
    document.body.style.overflow = 'auto';
    document.documentElement.style.overflow = 'auto';
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
}

function openEditNotesModal(itemId) {
    const item = cart.find(i => i.id === itemId);
    if (!item) return;
    
    currentEditingItemId = itemId;
    
    const modal = document.getElementById('editNotesModal');
    const productName = document.getElementById('editNotesProductName');
    const notesInput = document.getElementById('editNotesInput');
    
    if (!modal || !productName || !notesInput) return;
    
    productName.textContent = item.name;
    notesInput.value = item.notes || '';
    
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    
    setTimeout(() => {
        notesInput.focus();
    }, 100);
}

function closeEditNotesModal() {
    const modal = document.getElementById('editNotesModal');
    modal.classList.remove('active');
    
    document.body.style.overflow = 'auto';
    document.documentElement.style.overflow = 'auto';
    
    currentEditingItemId = null;
}

function saveProductNotes() {
    if (!currentEditingItemId) return;
    
    const notesInput = document.getElementById('editNotesInput');
    if (!notesInput) return;
    
    const notes = notesInput.value.trim();
    
    const itemIndex = cart.findIndex(i => i.id === currentEditingItemId);
    
    if (itemIndex !== -1) {
        const item = cart[itemIndex];
        cart[itemIndex].notes = notes;
        
        try {
            saveCartToStorage();
        } catch (error) {
            alert('Error al guardar las notas. Por favor intenta de nuevo.');
            return;
        }
        
        updateCartDisplay();
        
        if (notes) {
            showNotification(`¡Nota agregada a ${item.name}!`);
        } else {
            showNotification(`¡Nota eliminada de ${item.name}!`);
        }
    }
    
    closeEditNotesModal();
}

function clearProductNotes() {
    if (!currentEditingItemId) return;
    
    const item = cart.find(i => i.id === currentEditingItemId);
    if (item) {
        item.notes = '';
        
        saveCartToStorage();
        updateCartDisplay();
        
        showNotification(`¡Nota eliminada de ${item.name}!`);
    }
    
    closeEditNotesModal();
}

function orderProduct() {
    if (currentProduct) {
        addToCart();
        closeProductModal();
        showNotification(`✅ ${currentProduct.name} agregado al carrito`);
    }
}

// Event listeners
document.addEventListener('click', function(event) {
    const unifiedModal = document.getElementById('unifiedModal');
    const unifiedModalContent = unifiedModal ? unifiedModal.querySelector('.modal-content') : null;
    
    if (event.target === unifiedModal && unifiedModalContent && !unifiedModalContent.contains(event.target)) {
        closeUnifiedModal();
    }
    
    const modal = document.getElementById('productModal');
    const modalContent = document.querySelector('.modal-content');
    
    if (event.target === modal && !modalContent.contains(event.target)) {
        closeProductModal();
    }
    
    const editNotesModal = document.getElementById('editNotesModal');
    if (editNotesModal && editNotesModal.classList.contains('active')) {
        if (event.target === editNotesModal) {
            closeEditNotesModal();
        }
    }
    
    const confirmModal = document.getElementById('confirmOrderModal');
    if (confirmModal && event.target === confirmModal) {
        closeConfirmModal();
    }
    
    const orderConfirmationModal = document.getElementById('orderConfirmationModal');
    if (event.target === orderConfirmationModal) {
        closeOrderConfirmation();
    }
});

document.addEventListener('keydown', function(event) {
    if (event.key === 'Escape') {
        closeProductModal();
        closeUnifiedModal();
        
        const editNotesModal = document.getElementById('editNotesModal');
        if (editNotesModal && editNotesModal.classList.contains('active')) {
            closeEditNotesModal();
        }
    }
});

window.addEventListener('resize', function() {
    const activeModals = document.querySelectorAll('.modal-overlay.active, .modal-overlay[style*="display: flex"]');
    if (activeModals.length === 0 && document.body.style.overflow === 'hidden') {
        forceRestoreBodyScroll();
    }
});

setInterval(function() {
    const activeModals = document.querySelectorAll('.modal-overlay.active, .modal-overlay[style*="display: flex"]');
    if (activeModals.length === 0 && document.body.style.overflow === 'hidden') {
        forceRestoreBodyScroll();
    }
}, 5000);

window.addEventListener('load', function() {
    const activeModals = document.querySelectorAll('.modal-overlay.active, .modal-overlay[style*="display: flex"]');
    if (activeModals.length === 0) {
        forceRestoreBodyScroll();
    }
});

// Limpiar animación al cerrar/recargar la página
window.addEventListener('beforeunload', function() {
    cleanupSearchTypingAnimation();
});

// Limpiar si hay algún problema con la animación después de un tiempo
setInterval(function() {
    if (!isPageVisible || !typingAnimationEnabled || isUserTyping) {
        if (typingInterval) {
            clearInterval(typingInterval);
            typingInterval = null;
        }
    }
}, 5000); // Verificar cada 5 segundos

document.addEventListener('DOMContentLoaded', function() {
    scheduleHardRefresh();
    // Cargar orígenes de transacción disponibles
    cargarOrigenesDisponibles();
    
    // Mostrar información de mesas disponibles
    mostrarInfoMesas();
    
    if (!window.SELECTED_BUSINESS_ID) {
        showErrorMessage('Error: No se pudo identificar el negocio');
        return;
    }
    
    loadProductData().catch(error => {
        showErrorMessage(`Error cargando datos: ${error.message}`);
    });
    
    setTimeout(() => {
        const activeModals = document.querySelectorAll('.modal-overlay.active, .modal-overlay[style*="display: flex"]');
        if (activeModals.length === 0) {
            forceRestoreBodyScroll();
        }
    }, 100);
});

// ========================================
// FUNCIONES PARA GESTIÓN DE TIPO DE PEDIDO
// ========================================

function negocioSoloMesa() {
    if (!Array.isArray(window.origenesDisponibles) || window.origenesDisponibles.length === 0) {
        return false;
    }

    const origenesActivos = window.origenesDisponibles.filter(Boolean);
    if (origenesActivos.length === 0) {
        return false;
    }

    return origenesActivos.every(origen => (origen.tipo || '').toLowerCase() === 'ubicacion_con_mesas');
}

function cargarOrigenesDisponibles() {
    const selectTipoPedido = document.getElementById('tipoPedido');
    if (!selectTipoPedido || !window.origenesDisponibles) return;
    
    const tipoPedidoGroup = selectTipoPedido.closest('.form-group');
    const soloMesa = negocioSoloMesa();
    
    if (soloMesa) {
        selectTipoPedido.value = 'mesa';
        selectTipoPedido.required = false;
        if (tipoPedidoGroup) {
            tipoPedidoGroup.style.display = 'none';
        }
        cambiarTipoPedido();
        return;
    }
    
    selectTipoPedido.required = true;
    if (tipoPedidoGroup) {
        tipoPedidoGroup.style.display = 'block';
    }
    
    // Agregar orígenes de transacción disponibles al selector principal (excluyendo los que tienen mesas)
    window.origenesDisponibles.forEach(origen => {
        // No mostrar orígenes de tipo "ubicacion_con_mesas" (ese es "Tengo Mesa")
        const tipoOrigen = String(origen.tipo || '').toLowerCase();
        if (tipoOrigen !== 'ubicacion_con_mesas' && tipoOrigen !== 'consumo_interno') {
            const option = document.createElement('option');
            option.value = `origen_${origen.id}`;  // Prefijo para identificar que es un origen
            option.textContent = origen.nombre;
            option.dataset.origenId = origen.id;
            option.dataset.tipo = origen.tipo;
            option.dataset.icono = origen.icono;
            selectTipoPedido.appendChild(option);
        }
    });
}

function obtenerOrigenSeleccionado(tipoPedidoValue) {
    if (!tipoPedidoValue || !tipoPedidoValue.startsWith('origen_') || !Array.isArray(window.origenesDisponibles)) {
        return null;
    }

    const origenId = tipoPedidoValue.replace('origen_', '');
    return window.origenesDisponibles.find(origen => origen && String(origen.id) === String(origenId)) || null;
}

function origenPermiteMesaOpcional(origen) {
    if (!origen || !origen.tipo) return false;

    const tipoOrigen = String(origen.tipo).toLowerCase();
    return tipoOrigen === 'para_llevar' || tipoOrigen === 'pick_up';
}


function cambiarTipoPedido() {
    const selectTipoPedido = document.getElementById('tipoPedido');
    const mesaGroup = document.getElementById('mesaGroup');
    const tableNumberInput = document.getElementById('tableNumber');
    const tableNumberLabel = document.querySelector('label[for="tableNumber"]');
    const tipoPedidoGroup = selectTipoPedido ? selectTipoPedido.closest('.form-group') : null;
    const soloMesa = negocioSoloMesa();
    
    if (!selectTipoPedido || !mesaGroup || !tableNumberInput) return;
    
    if (soloMesa) {
        selectTipoPedido.value = 'mesa';
        selectTipoPedido.required = false;
        if (tipoPedidoGroup) {
            tipoPedidoGroup.style.display = 'none';
        }
        if (tableNumberLabel) {
            tableNumberLabel.textContent = 'Número de mesa o código de mesa:';
        }
        tableNumberInput.placeholder = 'Ej: 12 o A1';
    }
    
    const tipoPedido = soloMesa ? 'mesa' : selectTipoPedido.value;
    
    if (tipoPedido === 'mesa') {
        // Seleccionó "Tengo Mesa" - Mostrar campo de número de mesa
        mesaGroup.style.display = 'block';
        tableNumberInput.required = true;
        
        // Mostrar info de mesas disponibles
        mostrarInfoMesas();
    } else if (tipoPedido.startsWith('origen_')) {
        const origenSeleccionado = obtenerOrigenSeleccionado(tipoPedido);
        const mesaEsOpcional = origenPermiteMesaOpcional(origenSeleccionado);

        if (mesaEsOpcional) {
            // Selecciono origen para llevar/pickup - mesa opcional
            mesaGroup.style.display = 'none';
            tableNumberInput.required = false;
            tableNumberInput.value = ''; // Limpiar campo
        } else {
            // Cualquier otro origen requiere mesa
            mesaGroup.style.display = 'block';
            tableNumberInput.required = true;
            mostrarInfoMesas();
        }
    } else {

        // No ha seleccionado nada todavía
        mesaGroup.style.display = 'none';
        tableNumberInput.required = false;
    }
}

// ========================================
// FUNCIONES PARA VALIDACIÓN DE MESAS
// ========================================

function normalizarCodigoMesa(valor) {
    return (valor || '').toString().trim().toUpperCase();
}

function construirTextoMesasDisponibles() {
    if (!window.mesasInfo || !Array.isArray(window.mesasInfo.numeros) || window.mesasInfo.numeros.length === 0) {
        return 'Ingresa el código de tu mesa';
    }

    const mesas = window.mesasInfo.numeros.map(normalizarCodigoMesa).filter(Boolean);
    if (mesas.length <= 12) {
        return `Mesas disponibles: ${mesas.join(', ')}`;
    }

    return `Mesas disponibles: ${mesas.slice(0, 12).join(', ')}...`;
}

function mostrarInfoMesas() {
    const infoElement = document.getElementById('mesasRangoInfo');
    const tableInput = document.getElementById('tableNumber');

    if (!infoElement || !tableInput) return;

    if (window.mesasInfo && window.mesasInfo.total > 0) {
        infoElement.textContent = construirTextoMesasDisponibles();
        infoElement.style.display = 'block';
        infoElement.style.color = '#6c757d';
        infoElement.style.marginTop = '0.25rem';

        tableInput.removeEventListener('input', validarNumeroMesa);
        tableInput.removeEventListener('blur', validarNumeroMesa);
        tableInput.addEventListener('input', validarNumeroMesa);
        tableInput.addEventListener('blur', validarNumeroMesa);
    } else {
        infoElement.textContent = 'Ingresa el código de tu mesa';
        infoElement.style.display = 'block';
        infoElement.style.color = '#6c757d';
    }
}

function validarNumeroMesa() {
    const tableInput = document.getElementById('tableNumber');
    const infoElement = document.getElementById('mesasRangoInfo');

    if (!tableInput || !window.mesasInfo || !Array.isArray(window.mesasInfo.numeros)) return true;

    const numeroIngresado = normalizarCodigoMesa(tableInput.value);

    if (!numeroIngresado) {
        infoElement.textContent = construirTextoMesasDisponibles();
        infoElement.style.color = '#6c757d';
        tableInput.classList.remove('is-invalid', 'is-valid');
        return false;
    }

    const mesasDisponibles = window.mesasInfo.numeros || [];
    const mesaExiste = mesasDisponibles.some(mesa => normalizarCodigoMesa(mesa) === numeroIngresado);

    if (mesaExiste) {
        infoElement.textContent = 'Mesa válida';
        infoElement.style.color = '#28a745';
        tableInput.classList.remove('is-invalid');
        tableInput.classList.add('is-valid');
        return true;
    }

    infoElement.textContent = `Esta mesa no existe. ${construirTextoMesasDisponibles()}`;
    infoElement.style.color = '#dc3545';
    tableInput.classList.remove('is-valid');
    tableInput.classList.add('is-invalid');
    return false;
}

function validarMesaAntesDeEnviar(tableNumber) {
    if (!window.mesasInfo || !Array.isArray(window.mesasInfo.numeros)) {
        return true;
    }

    const codigoMesa = normalizarCodigoMesa(tableNumber);
    const mesasDisponibles = window.mesasInfo.numeros || [];
    const mesaExiste = mesasDisponibles.some(mesa => normalizarCodigoMesa(mesa) === codigoMesa);

    if (!mesaExiste) {
        showNotification(`La mesa ${codigoMesa} no existe. ${construirTextoMesasDisponibles()}`);
        return false;
    }

    return true;
}
