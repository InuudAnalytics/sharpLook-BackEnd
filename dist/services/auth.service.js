"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getUserById = exports.resetPassword = exports.requestPasswordReset = exports.loginWithVendorCheck = exports.loginWithClientCheck = exports.loginUser = exports.registerUser = void 0;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const prisma_1 = __importDefault(require("../config/prisma"));
const email_helper_1 = require("../helpers/email.helper");
const referral_1 = require("../utils/referral");
const wallet_service_1 = require("./wallet.service");
const registerUser = async (email, password, firstName, lastName, role, acceptedPersonalData, phone, referredByCode) => {
    const existingUser = await prisma_1.default.user.findFirst({
        where: {
            OR: [
                { email },
                { phone }
            ]
        }
    });
    if (existingUser) {
        if (existingUser.email === email && existingUser.phone === phone) {
            throw new Error("Email and phone number already in use");
        }
        else if (existingUser.email === email) {
            throw new Error("Email already in use");
        }
        else {
            throw new Error("Phone number already in use");
        }
    }
    const hashedPassword = await bcryptjs_1.default.hash(password, 10);
    const referralCode = (0, referral_1.generateReferralCode)();
    let creditWalletId = null;
    let referrerWalletId = null;
    const createdUser = await prisma_1.default.$transaction(async (tx) => {
        let referredById;
        if (referredByCode) {
            const referredByUser = await tx.user.findUnique({
                where: { referralCode: referredByCode },
                select: { id: true },
            });
            if (!referredByUser) {
                throw new Error("Invalid referral code.");
            }
            referredById = referredByUser.id;
        }
        const user = await tx.user.create({
            data: {
                email,
                password: hashedPassword,
                firstName,
                lastName,
                phone,
                role,
                referralCode,
                acceptedPersonalData,
                ...(referredById && { referredById }),
            },
        });
        const wallet = await tx.wallet.create({
            data: {
                balance: 0,
                status: "ACTIVE",
                userId: user.id,
            },
        });
        await tx.user.update({
            where: { id: user.id },
            data: { walletId: wallet.id },
        });
        if (referredById) {
            await tx.referral.create({
                data: {
                    referredById,
                    referredUserId: user.id,
                    amountEarned: 100,
                },
            });
            creditWalletId = wallet.id;
            const referrerWallet = await tx.wallet.findUnique({
                where: { userId: referredById },
                select: { id: true },
            });
            if (referrerWallet) {
                referrerWalletId = referrerWallet.id;
            }
        }
        return {
            ...user,
            wallet,
        };
    });
    if (creditWalletId) {
        await (0, wallet_service_1.creditWallet)(prisma_1.default, creditWalletId, 100);
    }
    if (referrerWalletId) {
        await (0, wallet_service_1.creditWallet)(prisma_1.default, referrerWalletId, 100);
    }
    return createdUser;
};
exports.registerUser = registerUser;
const loginUser = async (email, password) => {
    const user = await prisma_1.default.user.findUnique({
        where: { email },
        include: {
            vendorOnboarding: true,
            wallet: true,
        },
    });
    ;
    if (!user)
        throw new Error("Invalid credentials");
    const match = await bcryptjs_1.default.compare(password, user.password);
    if (!match)
        throw new Error("Invalid credentials");
    const token = jsonwebtoken_1.default.sign({ id: user.id, role: user.role, walletId: user.wallet?.id }, process.env.JWT_SECRET, {
        expiresIn: "7d",
    });
    return { token, user };
};
exports.loginUser = loginUser;
const loginWithClientCheck = async (email, password) => {
    const user = await prisma_1.default.user.findUnique({ where: { email } });
    if (!user)
        throw new Error("Invalid credentials");
    const match = await bcryptjs_1.default.compare(password, user.password);
    if (!match)
        throw new Error("Invalid credentials");
    const token = jsonwebtoken_1.default.sign({
        id: user.id,
        email: user.email,
        role: user.role,
        // ✅ get vendor ID from the related record
    }, process.env.JWT_SECRET, { expiresIn: "7d" });
    let message;
    if (user.role === "CLIENT") {
        if (user.preferredLatitude == null || user.preferredLongitude == null) {
            message = "No Location";
        }
    }
    return { token, user, message };
};
exports.loginWithClientCheck = loginWithClientCheck;
const loginWithVendorCheck = async (email, password) => {
    const user = await prisma_1.default.user.findUnique({
        where: { email },
        include: {
            vendorOnboarding: true, // 👈 this tells Prisma to load the related data
        },
    });
    if (!user)
        throw new Error("Invalid credentials");
    const match = await bcryptjs_1.default.compare(password, user.password);
    if (!match)
        throw new Error("Invalid credentials");
    const token = jsonwebtoken_1.default.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
        expiresIn: "7d",
    });
    const existingVendorProfile = await prisma_1.default.vendorOnboarding.findUnique({
        where: { userId: user.id },
    });
    let vendorProfile = await prisma_1.default.vendorOnboarding.upsert({
        where: { userId: user.id },
        update: {},
        create: {
            userId: user.id,
            identityImage: "",
            serviceType: existingVendorProfile.serviceType,
            specialties: [],
            portfolioImages: [],
        },
    });
    let message;
    if (!vendorProfile.businessName) {
        message = "Please complete your vendor profile (business Name required).";
    }
    else if (vendorProfile.latitude == null || vendorProfile.longitude == null) {
        message = "No Location";
    }
    return { token, user, vendorProfile, message };
};
exports.loginWithVendorCheck = loginWithVendorCheck;
// requestPassword handler
const RESET_TOKEN_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
// Generate a 6-digit numeric token
function generateNumericToken() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}
const requestPasswordReset = async (email) => {
    const user = await prisma_1.default.user.findUnique({ where: { email } });
    if (!user)
        throw new Error("User not found");
    // Generate 6-digit numeric token
    const rawToken = generateNumericToken();
    const hashedToken = await bcryptjs_1.default.hash(rawToken, 10);
    const tokenExp = new Date(Date.now() + RESET_TOKEN_EXPIRY_MS);
    // Save hashed token + expiry
    await prisma_1.default.user.update({
        where: { email },
        data: { resetToken: hashedToken, resetTokenExp: tokenExp },
    });
    // Email the user the 6-digit OTP
    await (0, email_helper_1.sendMail)(email, "Password Reset Code", `
      <p>Use the code below to reset your password. It expires in 10 minutes:</p>
      <h2>${rawToken}</h2>
    `);
};
exports.requestPasswordReset = requestPasswordReset;
const resetPassword = async (email, token, newPassword) => {
    const user = await prisma_1.default.user.findUnique({ where: { email } });
    if (!user || !user.resetToken || user.resetTokenExp < new Date()) {
        throw new Error("Invalid or expired code");
    }
    // Compare entered numeric token with hashed one in DB
    const isValid = await bcryptjs_1.default.compare(token, user.resetToken);
    if (!isValid)
        throw new Error("Invalid or expired code");
    const hashedPassword = await bcryptjs_1.default.hash(newPassword, 10);
    await prisma_1.default.user.update({
        where: { email },
        data: {
            password: hashedPassword,
            resetToken: null,
            resetTokenExp: null,
        },
    });
};
exports.resetPassword = resetPassword;
// inuud code
// export const resetPassword = async (email: string, token: string, newPassword: string) => {
//   const user = await prisma.user.findUnique({ where: { email } })
//   if (!user || user.resetToken !== token || user.resetTokenExp! < new Date()) {
//     throw new Error("Invalid or expired token")
//   }
//   const hashed = await bcrypt.hash(newPassword, 10)
//   await prisma.user.update({
//     where: { email },
//     data: {
//       password: hashed,
//       resetToken: null,
//       resetTokenExp: null,
//     },
//   })
// }
// inuud code
// export const requestPasswordReset = async (email: string) => {
//   const user = await prisma.user.findUnique({ where: { email } })
//   if (!user) throw new Error("User not found")
//   const token = crypto.randomBytes(32).toString("hex")
//   const tokenExp = new Date(Date.now() + 1000 * 60 * 10)
//   await prisma.user.update({
//     where: { email },
//     data: { resetToken: token, resetTokenExp: tokenExp },
//   })
//   await sendMail(
//     email,
//     "Password Reset Token",
//     `<p>Use this token to reset your password: <b>${token}</b></p>`
//   )
// }
const getUserById = async (userId) => {
    return await prisma_1.default.user.findUnique({
        where: { id: userId },
        include: {
            vendorOnboarding: true,
            clientBookings: true,
            vendorBookings: true,
            products: true,
            vendorAvailability: true,
            // promotions: true,
            vendorReviews: true,
            clientReviews: true,
            notifications: true,
        },
    });
};
exports.getUserById = getUserById;
