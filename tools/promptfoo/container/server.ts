import * as express from 'express';
import * as AWS from 'aws-sdk';
import { evaluate } from './evaluate';

const app = express();
const port = process.env.PORT || 3000;
const s3 = new AWS.S3();

interface EvaluationRequest {
  inputBucket: string;
  inputKey: string;
  outputBucket: string;
}

// Middleware
app.use(express.json());

// Health check endpoint
app.get('/health', (req: express.Request, res: express.Response): void => {
  res.status(200).send('OK');
});

// Evaluation endpoint
app.post('/evaluate', async (req: express.Request, res: express.Response): Promise<void> => {
  try {
    const { inputBucket, inputKey, outputBucket } = req.body as EvaluationRequest;
    
    if (!inputBucket || !inputKey || !outputBucket) {
      res.status(400).json({ error: 'Missing required parameters' });
      return;
    }
    
    console.log(`Processing evaluation request for ${inputBucket}/${inputKey}`);
    
    // Get the input data from S3
    const inputData = await s3.getObject({
      Bucket: inputBucket,
      Key: inputKey
    }).promise();
    
    const promptData = JSON.parse(inputData.Body?.toString('utf-8') || '{}');
    
    // Run the evaluation
    const results = await evaluate(promptData);
    
    // Upload results to S3
    const outputKey = `results/${Date.now()}-evaluation.json`;
    await s3.putObject({
      Bucket: outputBucket,
      Key: outputKey,
      Body: JSON.stringify(results, null, 2),
      ContentType: 'application/json'
    }).promise();
    
    console.log(`Evaluation completed successfully. Results saved to ${outputBucket}/${outputKey}`);
    
    res.json({
      status: 'SUCCESS',
      outputKey
    });
  } catch (error) {
    console.error('Error in evaluation:', error);
    res.status(500).json({
      error: 'Evaluation failed',
      details: error instanceof Error ? error.message : String(error)
    });
  }
});

// Start the server
app.listen(port, () => {
  console.log(`Promptfoo evaluation server running on port ${port}`);
});