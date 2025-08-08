const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
require("dotenv").config();
const path = require("path");

const PDFDocument = require("pdfkit");
console.log(" Starting Aarogya Quiz Application...");
console.log(" Loading dependencies...");

const app = express();

console.log(" Setting up middleware...");

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Request logging middleware for debugging
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

console.log("🔌 Attempting to connect to MongoDB...");
console.log("🔑 MongoDB URI exists:", !!process.env.MONGO_URI);

if (!process.env.MONGO_URI) {
  console.error("❌ MONGO_URI environment variable is not set!");
  console.log(
    "💡 Please create a .env file with MONGO_URI=mongodb://localhost:27017/aarogya_quiz"
  );
  process.exit(1);
}

mongoose
  .connect(process.env.MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  })
  .then(() => {
    console.log(" MongoDB connected successfully");
    console.log(" Database name:", mongoose.connection.name);
  })
  .catch((err) => {
    console.error("❌ MongoDB connection error:", err.message);
    console.error(" Full error:", err);
    setTimeout(() => {
      console.log(" Retrying MongoDB connection...");
      mongoose.connect(process.env.MONGO_URI);
    }, 3001);
  });

// Handle MongoDB connection events
mongoose.connection.on("connected", () => {
  console.log(" Mongoose connected to MongoDB");
});

mongoose.connection.on("error", (err) => {
  console.error("❌ Mongoose connection error:", err);
});

mongoose.connection.on("disconnected", () => {
  console.log("⚠️ Mongoose disconnected from MongoDB");
});

// 📋 Mongoose Schema with validation
const submissionSchema = new mongoose.Schema({
  email: {
    type: String,
    required: [true, "Email is required"],
    unique: true,
    lowercase: true,
    trim: true,
    // Updated email validation - accepts any valid email format
    match: [
      /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/,
      "Invalid email format",
    ],
  },
  answer: {
    type: String,
    required: [true, "Answer is required"],
    trim: true,
    minlength: [10, "Answer must be at least 10 characters long"],
    maxlength: [2000, "Answer cannot exceed 2000 characters"],
  },
  submittedAt: {
    type: Date,
    default: Date.now,
  },
  ipAddress: {
    type: String,
    default: null,
  },
});

// Add indexes for better performance
submissionSchema.index({ email: 1 });
submissionSchema.index({ submittedAt: -1 });

const Submission = mongoose.model("Submission", submissionSchema);

app.get("/", (req, res) => {
  res.json({
    message: "🎉 Welcome to Aarogya Quiz API!",
    version: "1.0.0",
    timestamp: new Date().toISOString(),
    status: "healthy",
    database: "aarogya_quiz",
    availableRoutes: {
      "GET /": "API welcome message",
      "GET /api/health": "Health check",
      "POST /submit": "Submit quiz answer",
      "GET /admin/submissions": "Get all submissions (admin)",
      "DELETE /admin/submissions/:email": "Delete submission by email (admin)",
      "GET /download-pdf": "Download submissions as PDF",
    },
  });
});

app.get("/api/health", (req, res) => {
  const dbStatus =
    mongoose.connection.readyState === 1 ? "connected" : "disconnected";

  res.json({
    message: " API is healthy!",
    database: dbStatus,
    databaseName: mongoose.connection.name,
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    memory: process.memoryUsage(),
  });
});

// SUBMIT QUIZ ROUTE
app.post("/submit", async (req, res) => {
  console.log("📥 Received submission:", {
    email: req.body.email,
    answerLength: req.body.answer?.length,
  });

  const { email, answer } = req.body;

  // Input validation
  if (!email || !answer) {
    return res.status(400).json({
      success: false,
      message: "❌ Email and answer are required",
      received: { email: !!email, answer: !!answer },
    });
  }

  // Basic email validation
  const emailRegex = /^[a-zA-Z0-9._%+-]+@nitj\.ac\.in$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({
      success: false,
      message: "❌ Please provide a valid college email address",
    });
  }

  if (answer.trim().length < 10) {
    return res.status(400).json({
      success: false,
      message: `❌ Answer must be at least 10 characters long (current: ${
        answer.trim().length
      })`,
    });
  }

  if (answer.trim().length > 2000) {
    return res.status(400).json({
      success: false,
      message: `❌ Answer cannot exceed 2000 characters (current: ${
        answer.trim().length
      })`,
    });
  }

  try {
    // Check if user already submitted
    const existingSubmission = await Submission.findOne({
      email: email.toLowerCase(),
    });

    if (existingSubmission) {
      return res.status(400).json({
        success: false,
        message: "❌ You have already submitted your answer",
        submittedAt: existingSubmission.submittedAt,
      });
    }

    // Get client IP
    const clientIP =
      req.headers["x-forwarded-for"] ||
      req.connection.remoteAddress ||
      req.socket.remoteAddress ||
      (req.connection.socket ? req.connection.socket.remoteAddress : null);

    // Create new submission
    const submission = new Submission({
      email: email.toLowerCase(),
      answer: answer.trim(),
      ipAddress: clientIP,
    });

    await submission.save();

    console.log("✅ New submission saved:", email);

    res.status(201).json({
      success: true,
      message:
        " Submission successful! Thank you for participating in this quiz.",
      data: {
        email: submission.email,
        submittedAt: submission.submittedAt,
        answerLength: submission.answer.length,
      },
    });
  } catch (err) {
    console.error("❌ Error during submission:", err);

    // Handle duplicate key error
    if (err.code === 11000) {
      return res.status(400).json({
        success: false,
        message: "❌ You have already submitted your answer",
      });
    }

    // Handle validation errors
    if (err.name === "ValidationError") {
      const errorMessages = Object.values(err.errors).map((e) => e.message);
      return res.status(400).json({
        success: false,
        message: `❌ Validation Error: ${errorMessages.join(", ")}`,
      });
    }

    res.status(500).json({
      success: false,
      message: "❌ Server error. Please try again later.",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
});

// 👨‍💼 GET ALL SUBMISSIONS (Admin Route)
app.get("/admin/submissions", async (req, res) => {
  try {
    const submissions = await Submission.find({})
      .sort({ submittedAt: -1 })
      .select("-__v");

    console.log(` Fetched ${submissions.length} submissions`);

    res.json({
      success: true,
      message: "Aarogya Quiz submissions fetched successfully",
      count: submissions.length,
      submissions: submissions.map((sub) => ({
        email: sub.email,
        answer: sub.answer,
        submittedAt: sub.submittedAt,
        ipAddress: sub.ipAddress,
        answerLength: sub.answer.length,
      })),
    });
  } catch (err) {
    console.error("❌ Error fetching submissions:", err);
    res.status(500).json({
      success: false,
      message: "❌ Error fetching submissions",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
});

// 🗑️ DELETE SUBMISSION (Admin Route)
app.delete("/admin/submissions/:email", async (req, res) => {
  try {
    const { email } = req.params;
    console.log(`🗑️ Attempting to delete submission for: ${email}`);

    const result = await Submission.deleteOne({ email: email.toLowerCase() });

    if (result.deletedCount === 0) {
      return res.status(404).json({
        success: false,
        message: "❌ Submission not found",
        email: email,
      });
    }

    console.log(` Deleted submission for: ${email}`);

    res.json({
      success: true,
      message: " Submission deleted successfully",
      deletedEmail: email,
      deletedCount: result.deletedCount,
    });
  } catch (err) {
    console.error("❌ Error deleting submission:", err);
    res.status(500).json({
      success: false,
      message: "❌ Error deleting submission",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
});

//  PDF DOWNLOAD ROUTE
app.get("/download-pdf", async (req, res) => {
  try {
    console.log(" Generating Aarogya Quiz PDF report...");

    const submissions = await Submission.find().sort({ submittedAt: -1 });

    const doc = new PDFDocument({ margin: 30 });
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="aarogya_quiz_submissions.pdf"'
    );
    res.setHeader("Content-Type", "application/pdf");
    doc.pipe(res);

    // PDF Header
    doc
      .fontSize(20)
      .text("Aarogya Quiz Submissions Report", { align: "center" })
      .moveDown()
      .fontSize(12)
      .text(`Generated on: ${new Date().toLocaleString()}`, { align: "center" })
      .text(`Total Submissions: ${submissions.length}`, { align: "center" })
      .moveDown(2);

    // Submissions
    submissions.forEach((submission, index) => {
      const sanitizedAnswer = submission.answer.replace(/[%]/g, "");
      doc
        .fontSize(14)
        .text(`Submission #${index + 1}`, { underline: true })
        .fontSize(10)
        .text(`Email: ${submission.email}`)
        .text(`Submitted: ${new Date(submission.submittedAt).toLocaleString()}`)
        .text(`IP Address: ${submission.ipAddress || "Not recorded"}`)
        .moveDown(0.5)
        .fontSize(10)
        .text("Answer:", { continued: false })
        .text(sanitizedAnswer, { indent: 20 })
        .text("─".repeat(80))
        .moveDown(1);

      // Add page break if needed
      if (doc.y > 700) {
        doc.addPage();
      }
    });

    doc.end();
    console.log(" PDF generated successfully");
  } catch (err) {
    console.error("❌ Error generating PDF:", err);
    res.status(500).json({
      success: false,
      message: "❌ Failed to generate PDF",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
});

// 🔍 GET SUBMISSION BY EMAIL
app.get("/admin/submissions/email/:email", async (req, res) => {
  try {
    const { email } = req.params;
    const submission = await Submission.findOne({
      email: email.toLowerCase(),
    }).select("-__v");

    if (!submission) {
      return res.status(404).json({
        success: false,
        message: "❌ Submission not found",
        email: email,
      });
    }

    res.json({
      success: true,
      message: "✅ Submission found",
      submission: {
        email: submission.email,
        answer: submission.answer,
        submittedAt: submission.submittedAt,
        ipAddress: submission.ipAddress,
        answerLength: submission.answer.length,
      },
    });
  } catch (err) {
    console.error("❌ Error fetching submission:", err);
    res.status(500).json({
      success: false,
      message: "❌ Error fetching submission",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
});

// Catch-All for Frontend Routing
app.get("*", (req, res) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/admin/")) {
    res.status(404).json({
      success: false,
      message: "❌ API endpoint not found",
      path: req.path,
      method: req.method,
    });
  } else {
    res.sendFile(path.join(__dirname, "public", "index.html"));
  }
});

// ⚠️ Error handling middleware
app.use((err, req, res, next) => {
  console.error("❌ Unhandled error:", err);
  res.status(500).json({
    success: false,
    message: "❌ Internal server error",
    error: process.env.NODE_ENV === "development" ? err.message : undefined,
  });
});

// Handle unhandled promise rejections
process.on("unhandledRejection", (err) => {
  console.error("❌ Unhandled Promise Rejection:", err);
  process.exit(1);
});

// Handle uncaught exceptions
process.on("uncaughtException", (err) => {
  console.error("❌ Uncaught Exception:", err);
  process.exit(1);
});

// 🚀 Start server
const PORT = process.env.PORT || 3001;

console.log("Starting server...");
console.log("Port:", PORT);
console.log(" Environment:", process.env.NODE_ENV || "development");

const server = app
  .listen(PORT, "0.0.0.0", () => {
    console.log(`✅ Aarogya Quiz Server is running successfully!`);
    console.log(` Local URL: http://localhost:${PORT}`);
    console.log(` API Base URL: http://localhost:${PORT}`);
    console.log(" Available endpoints:");
    console.log("   GET  /                     - API welcome");
    console.log("   GET  /api/health          - Health check");
    console.log("   POST /submit              - Submit answer");
    console.log("   GET  /admin/submissions   - Get all submissions");
    console.log("   GET  /admin/submissions/email/:email - Get by email");
    console.log("   DELETE /admin/submissions/:email     - Delete by email");
    console.log("   GET  /download-pdf        - Download PDF report");
    console.log("🗄️ Database: aarogya_quiz");
  })
  .on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.log(` Port ${PORT} is already in use`);
      console.log(`Try: kill -9 $(lsof -ti :${PORT})`);
      console.log(` Or use different port: PORT=3001 npm run dev`);
      process.exit(1);
    } else {
      console.error("❌ Server error:", err);
      process.exit(1);
    }
  });

// Graceful shutdown
process.on("SIGTERM", () => {
  console.log("🛑 SIGTERM received, shutting down...");
  server.close(() => {
    console.log("✅ Server closed");
    mongoose.connection.close(false, () => {
      console.log("✅ MongoDB connection closed");
      process.exit(0);
    });
  });
});

process.on("SIGINT", () => {
  console.log("🛑 SIGINT received, shutting down...");
  server.close(() => {
    console.log("✅ Server closed");
    mongoose.connection.close(false, () => {
      console.log("✅ MongoDB connection closed");
      process.exit(0);
    });
  });
});
