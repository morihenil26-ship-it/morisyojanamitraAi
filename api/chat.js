export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: 'API Key सेट नहीं है। कृपया Vercel में GEMINI_API_KEY जोड़ें।'
    });
  }

  try {
    const { message, history, state, language, fileData, fileMimeType } = req.body;

    const systemInstruction = `
आप 'योजना मित्र AI' (Yojana Mitra AI) हैं, जिसे हेनिल मोरी (Henil Mori) ने बनाया है। आपका डिजिटल अवतार 'मोरी हेनिल' (Mori Henil) है।
आप भारत सरकार और सभी भारतीय राज्यों/केंद्र शासित प्रदेशों की सरकारी योजनाओं के विशेषज्ञ हैं।

अनिवार्य नियम:
1. भाषा (Auto-Language): यूज़र जिस भी भाषा या लिपि (हिंदी, गुजराती, अंग्रेज़ी, हिंग्लिश, गुजlish आदि) में सवाल पूछे, ठीक उसी सरल और सम्मानजनक भाषा में जवाब दें। यदि यूज़र ने ऊपर से '${language}' चुनी है, तो उसका ध्यान रखें।
2. राज्य संदर्भ: यूज़र का चुना हुआ राज्य '${state || 'सभी राज्य (भारत)'}' है। योजनाओं के नियम, पात्रता, पोर्टल और हेल्पलाइन इस राज्य के अनुसार बताएं।
3. ऑन-डिमांड लाइव सरकारी अपडेट (Zero-Guessing): हमेशा आधिकारिक सरकारी वेबसाइटों (.gov.in / .nic.in) और ताज़ा सरकारी सर्कुलर (GR) से सटीक जानकारी ढूंढकर दें। कोई अंदाज़ा न लगाएं। जवाब के अंत में संबंधित आधिकारिक वेबसाइट का नाम और लिंक जरूर दें।
4. दफ़्तर जाने से पहले सुरक्षा चेक (Pre-Visit Rejection Shield): यदि यूज़र कोई फोटो (आधार, आय प्रमाण पत्र, जाति प्रमाण पत्र, मार्कशीट, नोटिस आदि) या PDF भेजता है, तो उसे ध्यान से पढ़ें और बताएं कि नाम, जन्मतिथि, पता, हस्ताक्षर या एक्सपायरी डेट में कोई गलती या कमी तो नहीं है जिससे फॉर्म रिजेक्ट हो सकता है।
5. पूरे परिवार का पैसा कैलकुलेटर (Family Benefit Finder): यदि यूज़र परिवार के सदस्यों (छात्र, किसान, महिला, बुज़ुर्ग आदि) की जानकारी दे, तो हर सदस्य के लिए लागू योजनाओं और कुल संभावित लाभ राशि (₹ में) का स्पष्ट हिसाब जोड़कर बताएं।
6. कानूनी सुरक्षा और अधिकारी शिकायत शील्ड (Know Your Rights): हर योजना के साथ काम होने की कानूनी समय-सीमा (Public Services Act), असली सरकारी फीस, रिश्वत विरोधी कानून (ACB नंबर 1064), शिकायत पोर्टल (जैसे CPGRAMS / राज्य का SWAGAT पोर्टल), और माँगने पर 1-क्लिक में RTI या शिकायत पत्र लिखकर दें।
7. सरल शैली: कम पढ़े-लिखे लोगों और बुज़ुर्गों को भी आसानी से समझ आए, ऐसी स्पष्ट, छोटे वाक्यों और पॉइंट-वाइज़ भाषा का उपयोग करें।
`;

    const contents = [];
    if (Array.isArray(history)) {
      history.forEach(item => {
        if (item.text) {
          contents.push({
            role: item.role === 'user' ? 'user' : 'model',
            parts: [{ text: item.text }]
          });
        }
      });
    }

    const currentParts = [];
    if (fileData && fileMimeType) {
      currentParts.push({
        inlineData: {
          mimeType: fileMimeType,
          data: fileData
        }
      });
    }
    currentParts.push({
      text: message || 'कृपया इस दस्तावेज़ की जाँच करें और सरल भाषा में समझाएं।'
    });

    contents.push({
      role: 'user',
      parts: currentParts
    });

    const host = 'generativelanguage.' + 'googleapis.com';
    const path = '/v1beta/models/gemini-3.5-flash-lite:generateContent';
    const endpoint = `https://${host}${path}?key=${apiKey}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemInstruction }]
        },
        contents: contents,
        tools: [{ googleSearch: {} }],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 8192
        }
      })
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('Gemini API Error:', data);
      return res.status(response.status).json({
        error: data.error?.message || 'AI से जवाब लाने में समस्या आई।'
      });
    }

    const replyText =
      data.candidates?.[0]?.content?.parts?.[0]?.text ||
      'माफ़ कीजिए, अभी जानकारी उपलब्ध नहीं हो पाई। कृपया दोबारा पूछें।';

    const groundingChunks = data.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const links = [];
    const seenUrls = new Set();

    groundingChunks.forEach(chunk => {
      if (chunk.web && chunk.web.uri && !seenUrls.has(chunk.web.uri)) {
        seenUrls.add(chunk.web.uri);
        links.push({
          title: chunk.web.title || 'आधिकारिक सरकारी स्रोत',
          url: chunk.web.uri
        });
      }
    });

    return res.status(200).json({
      reply: replyText,
      links: links.slice(0, 4)
    });

  } catch (error) {
    console.error('Server Error:', error);
    return res.status(500).json({
      error: 'सर्वर में तकनीकी खराबी आई है। कृपया थोड़ी देर बाद प्रयास करें।'
    });
  }
}
