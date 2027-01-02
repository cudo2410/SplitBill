import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';

export const RECEIPT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    store_name: {
      type: 'string',
      description: 'Tên cửa hàng, siêu thị hoặc quán ăn trên hóa đơn. Để chuỗi rỗng nếu không thấy.',
    },
    bill_date: {
      type: 'string',
      description: 'Ngày in trên hóa đơn định dạng YYYY-MM-DD. Để chuỗi rỗng nếu không thấy.',
    },
    items: {
      type: 'array',
      description: 'Danh sách từng mặt hàng trên hóa đơn.',
      items: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Tên mặt hàng bằng tiếng Việt gọn gàng, rõ nghĩa.',
          },
          unit_price: {
            type: 'number',
            description: 'Đơn giá 1 đơn vị (VND, số nguyên không kèm dấu chấm/phẩy).',
          },
          quantity: {
            type: 'number',
            description: 'Số lượng (mặc định 1 nếu hóa đơn không ghi rõ).',
          },
          discount: {
            type: 'number',
            description: 'Giảm giá riêng của dòng hàng này (số âm hoặc 0, VND).',
          },
          line_total: {
            type: 'number',
            description: 'Thành tiền của dòng hàng sau giảm giá riêng (VND).',
          },
          note: {
            type: 'string',
            description: 'Ghi chú ngắn nếu có (VD: khuyến mãi, size, trọng lượng).',
          },
        },
        required: ['name', 'unit_price', 'quantity', 'discount', 'line_total'],
      },
    },
    extra_discount: {
      type: 'number',
      description: 'Giảm giá / voucher toàn hóa đơn không gắn riêng từng món (số âm hoặc 0, VND).',
    },
    extra_fee: {
      type: 'number',
      description: 'Phí ship / phí phục vụ / VAT tách riêng chưa cộng vào từng món (số dương hoặc 0, VND).',
    },
    printed_total: {
      type: 'number',
      description: 'Tổng tiền thanh toán cuối cùng in trên hóa đơn (VND). Để 0 nếu không đọc được.',
    },
    confidence_note: {
      type: 'string',
      description: 'Ghi chú ngắn tiếng Việt nếu ảnh mờ, bị cắt hoặc có dòng nghi ngờ sai số.',
    },
  },
  required: [
    'store_name',
    'bill_date',
    'items',
    'extra_discount',
    'extra_fee',
    'printed_total',
    'confidence_note',
  ],
};

const RECEIPT_SYSTEM_INSTRUCTION = [
  'Bạn là trợ lý OCR chuyên đọc hóa đơn mua sắm, siêu thị và quán ăn tại Việt Nam (tiền VND).',
  'Trích xuất chính xác từng mặt hàng, đơn giá, số lượng, giảm giá riêng của món, giảm giá toàn bill, phụ phí/VAT tách riêng và tổng thanh toán in trên bill.',
  'Quy tắc số tiền: luôn trả về số nguyên VND thuần túy (VD: 59000 thay vì "59.000đ" hay "59,000").',
  'Nếu một dòng ghi khuyến mãi/giảm giá riêng gắn với món, ghi discount là số âm (VD: -1800).',
  'Nếu hóa đơn có voucher hoặc giảm giá chung ở cuối bill, ghi extra_discount là số âm.',
  'Không tự bịa dòng không có trên ảnh. Nếu có chỗ mờ hoặc mất góc, ghi chú ngắn bằng tiếng Việt vào confidence_note.',
  'Nếu có nhiều ảnh gửi kèm, chúng là các đoạn chụp nối tiếp từ trên xuống dưới của CÙNG MỘT hóa đơn dài (mép ảnh sau có thể trùng vài dòng với mép ảnh trước). Hãy ghép nối toàn bộ các mặt hàng theo đúng thứ tự, loại bỏ các dòng bị trùng lặp giữa 2 ảnh liền kề, và chỉ lấy 1 giá trị extra_discount, extra_fee, printed_total cuối cùng của cả hóa đơn.',
  'Chỉ trả về JSON hợp lệ theo đúng schema được yêu cầu.',
].join('\n');

function createHttpError(message, status = 500) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function toFiniteNumber(value, fallback = 0) {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export function normalizeReceiptResult(raw = {}) {
  const rawItems = Array.isArray(raw?.items) ? raw.items : [];
  let itemsSubtotal = 0;

  const items = rawItems
    .map((item) => {
      const name = String(item?.name || '').trim();
      const rawQty = toFiniteNumber(item?.quantity, 1);
      const quantity = rawQty > 0 ? rawQty : 1;
      const rawDiscount = toFiniteNumber(item?.discount, 0);
      const discount = rawDiscount === 0 ? 0 : -Math.abs(Math.round(rawDiscount));
      const lineTotal = Math.round(toFiniteNumber(item?.line_total, 0));
      let unitPrice = Math.round(toFiniteNumber(item?.unit_price, 0));

      if (unitPrice === 0 && lineTotal !== 0) {
        unitPrice = Math.round((lineTotal - discount) / quantity);
      }

      const computedLine = Math.round(unitPrice * quantity + discount);
      itemsSubtotal += computedLine;

      return {
        name,
        unit_price: unitPrice,
        quantity,
        discount,
        line_total: lineTotal || computedLine,
        note: String(item?.note || '').trim(),
      };
    })
    .filter((item) => item.name || item.unit_price !== 0 || item.line_total !== 0);

  const rawExtraDiscount = toFiniteNumber(raw?.extra_discount, 0);
  const extraDiscount = rawExtraDiscount === 0 ? 0 : -Math.abs(Math.round(rawExtraDiscount));
  const extraFee = Math.max(0, Math.round(toFiniteNumber(raw?.extra_fee, 0)));
  const printedTotal = Math.round(toFiniteNumber(raw?.printed_total, 0));
  const computedTotal = Math.round(itemsSubtotal + extraDiscount + extraFee);
  const totalDiff = computedTotal - printedTotal;
  const hasMismatch = printedTotal > 0 && Math.abs(totalDiff) >= 500;

  const rawDate = String(raw?.bill_date || '').trim();
  const billDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : '';

  return {
    store_name: String(raw?.store_name || '').trim(),
    bill_date: billDate,
    items,
    extra_discount: extraDiscount,
    extra_fee: extraFee,
    printed_total: printedTotal,
    items_subtotal: Math.round(itemsSubtotal),
    computed_total: computedTotal,
    total_diff: totalDiff,
    has_mismatch: hasMismatch,
    confidence_note: String(raw?.confidence_note || '').trim(),
  };
}

export async function parseReceiptImage({ buffer, mimeType, images, tier = 'default' }) {
  if (!config.geminiApiKey) {
    throw createHttpError(
      'Chưa cấu hình GEMINI_API_KEY. Vui lòng thiết lập biến môi trường GEMINI_API_KEY trước khi quét hóa đơn.',
      503
    );
  }

  const rawList = Array.isArray(images) && images.length > 0
    ? images
    : buffer
      ? [{ buffer, mimeType }]
      : [];

  const normalizedImages = rawList.filter(
    (img) => img && Buffer.isBuffer(img.buffer) && img.buffer.length > 0
  );

  if (normalizedImages.length === 0) {
    throw createHttpError('Dữ liệu ảnh hóa đơn trống.', 400);
  }

  const normalizedTier = tier === 'pro' ? 'pro' : 'default';
  const model = normalizedTier === 'pro' ? config.geminiModelPro : config.geminiModelDefault;
  const isMulti = normalizedImages.length > 1;

  const inputParts = normalizedImages.map((img) => ({
    type: 'image',
    mime_type: String(img.mimeType || 'image/webp').trim() || 'image/webp',
    data: img.buffer.toString('base64'),
  }));
  inputParts.push({
    type: 'text',
    text: isMulti
      ? `Đây là ${normalizedImages.length} ảnh chụp nối tiếp từ trên xuống dưới của cùng một hóa đơn dài. Hãy ghép nối toàn bộ mặt hàng theo đúng thứ tự, loại bỏ các dòng bị trùng lặp ở phần mép chồng giữa 2 ảnh liên tiếp, lấy tổng tiền/giảm giá/phụ phí cuối cùng và trả về đúng 1 JSON theo schema.`
      : 'Hãy đọc ảnh hóa đơn này và trích xuất toàn bộ dữ liệu theo JSON schema.',
  });

  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
  const interaction = await ai.interactions.create({
    model,
    store: false,
    system_instruction: RECEIPT_SYSTEM_INSTRUCTION,
    generation_config: {
      temperature: 0.1,
      thinking_level: normalizedTier === 'pro' ? 'medium' : 'minimal',
    },
    input: inputParts,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: RECEIPT_JSON_SCHEMA,
    },
  });

  const text = String(interaction?.output_text || '').trim();
  if (!text) {
    throw createHttpError('Gemini không trả về dữ liệu cho ảnh hóa đơn này.', 502);
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw createHttpError('Không thể phân tích JSON kết quả từ Gemini.', 502);
  }

  return {
    model,
    tier: normalizedTier,
    receipt: normalizeReceiptResult(parsed),
  };
}
