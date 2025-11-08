"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendVendorOrderEmail = exports.sendMail = exports.transporter = void 0;
const nodemailer_1 = __importDefault(require("nodemailer"));
const dotenv_1 = __importDefault(require("dotenv"));
dotenv_1.default.config();
exports.transporter = nodemailer_1.default.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true, // use SSL
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
    },
});
const sendMail = async (to, subject, resetToken) => {
    try {
        const html = `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
        <h2 style="color: #fd0dc9ff;">SHARPLOOK Password Reset</h2>
        <p>Hello,</p>
        <p>We received a request to reset your password. Use the 6-digit code below to reset your password:</p>
        <h3 style="background-color:#f0f0f0; padding:10px; display:inline-block;">
        <strong>${resetToken}</strong>
        </h3>
       
        <p>This code will expire in 10 minutes.</p>
        <p>If you did not request a password reset, please ignore this email.</p>
        <hr>
        <p style="font-size:0.9em;color:#888;">SHARPLOOK Team</p>
      </div>
    `;
        const info = await exports.transporter.sendMail({
            from: `"SHARPLOOK" <${process.env.EMAIL_USER}>`,
            to,
            subject,
            html,
        });
        console.log(` Email sent to ${to}: ${info.messageId}`);
    }
    catch (error) {
        console.error(`Failed to send email to ${to}:`, error.message);
        throw new Error("Email could not be sent");
    }
};
exports.sendMail = sendMail;
// inuud
// export const transporter = nodemailer.createTransport({
//   host: "smtp.gmail.com",
//   port: 465,
//   secure: true, // upgrade later with STARTTLS
//   auth: {
//     user: process.env.EMAIL_USER,
//     pass: process.env.EMAIL_PASS,
//   },
// });
// export const sendMail = async (to: string, subject: string, html: string) => {
//   await transporter.sendMail({
//     from: `"SHARPLOOK" <${process.env.EMAIL_USER}>`,
//     to,
//     subject,
//     html,
//   })
// }
const sendVendorOrderEmail = async (to, { name, clientName, phone, items, total, deliveryType, }) => {
    const productList = items
        .map((item) => `<li style="margin-bottom: 6px;"><strong>${item.productName}</strong> — ₦${item.price} × ${item.quantity} = <strong>₦${item.total}</strong></li>`)
        .join("");
    const html = `
  <div style="font-family: 'Segoe UI', sans-serif; color: #2c3e50; background: #f9f9f9; padding: 30px;">
    <div style="max-width: 600px; margin: auto; background: #fff; border-radius: 10px; box-shadow: 0 0 10px rgba(0,0,0,0.07); padding: 25px;">
      <h2 style="color: #1abc9c;">🎉 New Order Alert!</h2>
      <p>Hi <strong>${name}</strong>,</p>

      <p style="font-size: 15px;">
        You've just received a new order from <strong>${clientName}</strong>, Kindly call the Customer at  <strong>${phone}</strong>
        Below are the glorious details of what you get to fulfill:
      </p>

      <ul style="list-style-type: none; padding-left: 0; margin: 20px 0;">
        ${productList}
      </ul>

      <p style="font-size: 16px;"><strong>Total Amount: ₦${total.toLocaleString()}</strong></p>

      <a href="https://yourdomain.com/dashboard" style="display: inline-block; margin-top: 20px; background: #1abc9c; color: white; text-decoration: none; padding: 12px 20px; border-radius: 5px;">
        🔧 Manage Orders in Dashboard
      </a>

      <p style="margin-top: 30px; font-size: 14px; color: #888;">💡 Tip: Delight your customers with timely delivery and thoughtful packaging.</p>
      
      <p style="margin-top: 40px;">With love,<br/><strong>— The SHARP Platform</strong></p>
    </div>
  </div>
  `;
    await (0, exports.sendMail)(to, "🛍️ New Order Received on SHARP!", html);
};
exports.sendVendorOrderEmail = sendVendorOrderEmail;
