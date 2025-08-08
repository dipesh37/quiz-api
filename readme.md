
## What it does
- Students submit quiz answers with their college email
- Saves answers to database 
- Prevents duplicate submissions
- Admins can see all answers
- Download all answers as PDF

## How to run this

### 1. Get the code

git clone <this-repo-url>
cd aarogya-quiz-api
```

### 2. Install stuff

npm install
```

### 3. Setup database
Create a `.env` file and add:
```
MONGO_URI=mongodb://localhost:27017/aarogya_quiz
PORT=3001
```

### 4. Start it
```bash
npm start
```

Go to `http://localhost:3001` - you should see a welcome message.

## How to use

### Submit an answer
Send POST request to `/submit`:
```json
{
  "email": "student@nitj.ac.in",
  "answer": "Your answer here..."
}
```

### See all answers (admin)
Go to: `http://localhost:3001/admin/submissions`

### Download PDF
Go to: `http://localhost:3001/download-pdf`

## Important notes
- Only `@nitj.ac.in` emails allowed
- Each person can submit only once
- Answer must be 10-2000 characters

## If something breaks
- Make sure MongoDB is running
- Check if port 3001 is free
- Run `npm install` again

That's it! 🎉
