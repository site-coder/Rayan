/**
 * ==========================================================================
 * اسم المشروع: متجر Rayan Shopping الإلكتروني الفاخر
 * الملف: whatsapp-order.js
 * الوصف: يتحقق من بيانات الطلب ثم يفتح واتساب برسالة منسّقة جاهزة
 * عبر رابط https://wa.me/.
 *
 * ملاحظة: رقم واتساب يُعدَّل في مكان واحد فقط:
 *   app.js  ->  AppState.config.whatsappNumber
 * ==========================================================================
 */

"use strict";

class WhatsAppOrderHandler {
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

    handleOrderSubmission() {
        if (this.isSubmitting) return;

        // 1. التحقق من وجود منتج محدد
        const orderItem = this.getOrderData();
        if (!orderItem) {
            this.showToast("لم يتم تحديد أي منتج للطلب! يرجى اختيار منتج من المتجر أولاً.", "warning");
            return;
        }

        // 2. التحقق من الحقول المطلوبة
        const formData = this.getFormData();
        if (!this.validateData(formData)) return;

        // 3. بناء الرابط وفتح واتساب (يجب أن يتم داخل نفس نقرة المستخدم حتى لا يحجبه المتصفح)
        this.isSubmitting = true;
        const url = this.buildWhatsAppUrl(formData, orderItem);
        const win = window.open(url, '_blank', 'noopener');

        if (!win) {
            // تم حجب النافذة المنبثقة: ننتقل لواتساب في نفس التبويب
            window.location.href = url;
            return;
        }

        this.showToast("تم فتح واتساب! اضغط إرسال لتأكيد طلبك.", "success");
        this.resetFormAndOrder();
        setTimeout(() => { window.location.href = "index.html"; }, 2000);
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
        const text = (id, fallback) => document.getElementById(id)?.textContent.trim() || fallback;
        const isHome = data.deliveryType === 'home';
        const lines = [
            "🛍️ *طلب جديد - Rayan Shopping*",
            "",
            "👤 *بيانات الزبون*",
            `الاسم: ${data.firstName} ${data.lastName}`,
            `الهاتف: ${data.phone}`,
            `الولاية: ${data.wilaya}`,
            `نوع التوصيل: ${isHome ? "توصيل للمنزل" : "توصيل للمكتب"}`
        ];
        if (isHome) {
            lines.push(`البلدية: ${data.municipality}`);
            lines.push(`العنوان: ${data.address}`);
        }
        lines.push(
            "",
            "📦 *تفاصيل الطلب*",
            `المنتج: ${this.clean(orderItem.name, 150)}`,
            `الكمية: ${orderItem.quantity}`,
            `سعر القطعة: ${Number(orderItem.price).toLocaleString('ar-DZ')} د.ج`,
            "",
            "💰 *الفاتورة*",
            `إجمالي المنتجات: ${text('summary-subtotal', '-')}`,
            `تكلفة التوصيل: ${text('summary-delivery-cost', '-')}`,
            `*المبلغ الإجمالي (الدفع عند الاستلام): ${text('summary-total', '-')}*`
        );
        return lines.join("\n");
    }

    buildWhatsAppUrl(data, orderItem) {
        const number = String(AppState.config.whatsappNumber).replace(/\D/g, '');
        return `https://wa.me/${number}?text=${encodeURIComponent(this.buildMessage(data, orderItem))}`;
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
    new WhatsAppOrderHandler().init();
});
