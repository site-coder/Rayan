/**
 * ==========================================================================
 * اسم المشروع: متجر Rayan Shopping الإلكتروني الفاخر
 * الملف: telegram-order.js
 * الوصف: يتحقق من بيانات الطلب ثم يرسله في الخلفية (fetch) إلى بوت تيليجرام
 * دون مغادرة صفحة المتجر.
 *
 * ملاحظة: توكن البوت ومعرّف المحادثة يُعدَّلان في مكان واحد فقط:
 *   app.js  ->  AppState.config.telegramBotToken / telegramChatId
 * ==========================================================================
 */

"use strict";

class TelegramOrderHandler {
    constructor() {
        this.submitButton = document.getElementById('submit-order-btn');
        this.form = document.getElementById('luxury-checkout-form');
        this.isSubmitting = false;
    }

    init() {
        if (!this.submitButton) return;
        this.submitButton.addEventListener('click', (e) => {
            e.preventDefault();
            this.handleOrderSubmission();
        });
    }

    async handleOrderSubmission() {
        if (this.isSubmitting) return;

        const orderItem = this.getOrderData();
        if (!orderItem) {
            this.showToast("لم يتم تحديد أي منتج للطلب! يرجى اختيار منتج من المتجر أولاً.", "warning");
            return;
        }

        const formData = this.getFormData();
        if (!this.validateData(formData)) return;

        this.setLoadingState(true);

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        let sent = false;

        try {
            const { telegramBotToken, telegramChatId } = AppState.config;
            const response = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    chat_id: telegramChatId,
                    text: this.buildMessage(formData, orderItem),
                    parse_mode: "HTML",
                    disable_web_page_preview: true
                }),
                signal: controller.signal
            });

            const result = await response.json();
            if (!response.ok || !result.ok) {
                throw new Error(result.description || "فشل إرسال الطلب.");
            }
            sent = true;
        } catch (error) {
            console.error("خطأ أثناء إرسال الطلب إلى تيليجرام:", error);
            const msg = error.name === "AbortError"
                ? "انتهت مهلة الاتصال. تحقق من الإنترنت وحاول مجدداً."
                : "تعذّر إرسال الطلب. يرجى المحاولة مرة أخرى.";
            this.showToast(msg, "warning");
        } finally {
            clearTimeout(timer);
        }

        if (sent) {
            // يبقى الزر معطّلاً لمنع التكرار حتى العودة للرئيسية
            this.setSuccessState();
            this.showToast("تم إرسال طلبك بنجاح! سنتصل بك قريباً لتأكيد الشحن والاستلام.", "success");
            this.resetFormAndOrder();
            setTimeout(() => { window.location.href = "index.html"; }, 2500);
        } else {
            this.setLoadingState(false);
        }
    }

    getOrderData() {
        if (AppState.state.order) return AppState.state.order;
        try {
            const stored = sessionStorage.getItem("rayan_shopping_order");
            return stored ? JSON.parse(stored) : null;
        } catch (e) {
            return null;
        }
    }

    // تنظيف النص: إزالة محارف التحكم وتقصير الطول
    clean(value, max = 300) {
        return String(value ?? "")
            .replace(/[\u0000-\u001F\u007F]/g, " ")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, max);
    }

    // تهريب رموز HTML حتى لا تتكسر الرسالة (parse_mode=HTML)
    esc(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
    }

    getFormData() {
        const deliveryTypeInput = document.querySelector('input[name="delivery-type"]:checked');
        return {
            firstName: this.clean(document.getElementById('first-name')?.value, 60),
            lastName: this.clean(document.getElementById('last-name')?.value, 60),
            phone: this.clean(document.getElementById('customer-phone')?.value, 20),
            wilaya: document.getElementById('wilaya-select')?.value || "",
            deliveryType: deliveryTypeInput ? deliveryTypeInput.value : "office",
            municipality: this.clean(document.getElementById('municipality')?.value, 80),
            address: this.clean(document.getElementById('address-details')?.value, 300)
        };
    }

    validateData(data) {
        if (!data.firstName || !data.lastName) {
            this.showToast("يرجى إدخال الاسم واللقب بالكامل.", "warning");
            return false;
        }

        if (!data.phone) {
            this.showToast("يرجى إدخال رقم الهاتف للتواصل.", "warning");
            return false;
        }

        // فحص الهاتف الجزائري (موبيليس، جازي، أوريدو)
        const cleanedPhone = data.phone.replace(/\s+/g, '');
        if (!/^0(5|6|7)[0-9]{8}$/.test(cleanedPhone)) {
            this.showToast("رقم الهاتف غير صحيح! يجب أن يبدأ بـ 05 أو 06 أو 07 متبوعاً بـ 8 أرقام.", "warning");
            return false;
        }

        if (!data.wilaya) {
            this.showToast("يرجى تحديد ولاية الشحن.", "warning");
            return false;
        }

        const wilayaObj = AppState.wilayas.find(w => w.name === data.wilaya);
        if (!wilayaObj) {
            this.showToast("الولاية المختارة غير صالحة.", "warning");
            return false;
        }

        const price = data.deliveryType === 'home' ? wilayaObj.home : wilayaObj.office;
        if (price === null) {
            this.showToast("عذراً، التوصيل غير متوفر حالياً لهذه الولاية.", "warning");
            return false;
        }

        if (data.deliveryType === 'home') {
            if (!data.municipality) {
                this.showToast("يرجى إدخال اسم البلدية للتوصيل المنزلي.", "warning");
                return false;
            }
            if (!data.address || data.address.length < 5) {
                this.showToast("يرجى كتابة عنوان المنزل بالتفصيل وبما لا يقل عن 5 أحرف.", "warning");
                return false;
            }
        }

        return true;
    }

    buildMessage(data, orderItem) {
        const text = (id, fallback) => this.esc(document.getElementById(id)?.textContent.trim() || fallback);
        const isHome = data.deliveryType === 'home';
        const time = new Date().toLocaleString('ar-DZ', { timeZone: 'Africa/Algiers', hour12: true });

        const lines = [
            "🛍️ <b>طلب جديد - Rayan Shopping</b>",
            "━━━━━━━━━━━━━━━",
            "",
            "👤 <b>بيانات الزبون</b>",
            `الاسم: ${this.esc(data.firstName)} ${this.esc(data.lastName)}`,
            `الهاتف: <code>${this.esc(data.phone)}</code>`,
            `الولاية: ${this.esc(data.wilaya)}`,
            `نوع التوصيل: ${isHome ? "توصيل للمنزل" : "توصيل للمكتب"}`
        ];
        if (isHome) {
            lines.push(`البلدية: ${this.esc(data.municipality)}`);
            lines.push(`العنوان: ${this.esc(data.address)}`);
        }
        lines.push(
            "",
            "📦 <b>تفاصيل الطلب</b>",
            `المنتج: ${this.esc(this.clean(orderItem.name, 150))}`,
            `الكمية: ${this.esc(orderItem.quantity)}`,
            `سعر القطعة: ${this.esc(Number(orderItem.price).toLocaleString('ar-DZ'))} د.ج`,
            "",
            "💰 <b>الفاتورة</b>",
            `إجمالي المنتجات: ${text('summary-subtotal', '-')}`,
            `تكلفة التوصيل: ${text('summary-delivery-cost', '-')}`,
            `<b>المبلغ الإجمالي (الدفع عند الاستلام): ${text('summary-total', '-')}</b>`,
            "",
            `🕒 ${this.esc(time)}`
        );
        return lines.join("\n");
    }

    setLoadingState(isLoading) {
        this.isSubmitting = isLoading;
        if (!this.submitButton) return;

        this.submitButton.disabled = isLoading;
        this.submitButton.style.opacity = isLoading ? "0.75" : "1";
        this.submitButton.style.cursor = isLoading ? "not-allowed" : "pointer";
        this.submitButton.innerHTML = isLoading
            ? `<i class="fa-solid fa-spinner"></i><span>جاري إرسال طلبك...</span>`
            : `<i class="fa-solid fa-circle-check"></i><span>تأكيد طلب الشراء الآن</span>`;
    }

    setSuccessState() {
        this.isSubmitting = true;
        if (!this.submitButton) return;
        this.submitButton.disabled = true;
        this.submitButton.style.opacity = "1";
        this.submitButton.style.cursor = "not-allowed";
        this.submitButton.innerHTML = `<i class="fa-solid fa-circle-check"></i><span>تم إرسال طلبك بنجاح</span>`;
    }

    showToast(message, type = 'success') {
        if (window.Helpers && typeof window.Helpers.showToast === 'function') {
            window.Helpers.showToast(message, type);
        }
    }

    resetFormAndOrder() {
        if (this.form) this.form.reset();
        if (window.ProductRepository && typeof window.ProductRepository.clearOrder === 'function') {
            window.ProductRepository.clearOrder();
        }
    }
}

document.addEventListener("DOMContentLoaded", () => {
    new TelegramOrderHandler().init();
});
