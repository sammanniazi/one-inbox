# Test guide: har department

**Logins** (http://localhost:3000, sab ka password `oneinbox-demo`)

| Login | Email |
|---|---|
| Clerk | `admin@oneinbox.test` |
| Finance | `finance@oneinbox.test` |
| Recovery | `recovery@oneinbox.test` |
| Customer Service | `customer.service@oneinbox.test` |
| Marketing & Leads | `marketing.leads@oneinbox.test` |
| File Transfer / Possession | `file.transfer.possession@oneinbox.test` |
| Sales | `sales@oneinbox.test` |

**Har test ke steps**
1. Doosre phone (ya us ke WhatsApp Web) se linked number par message ya tasveer bhejein. 15-20 second intezar karein.
2. Agar AI sawal kare to usi chat mein jawab dein.
3. Us department se login karein. Record "Ready to review" mein hona chahiye. Approve ya Reject karein.
4. Kisi doosre department se login karke dekhein: wahan yeh record nahi dikhna chahiye.

Ek test poora hone ke baad agla message bhejein. Tasveerein `samples/media/` mein hain.

## Finance
| # | Bhejein | Nateeja |
|---|---|---|
| F1 | `transfer-receipt-D-135.png` | D-135, Rs 500,000, bank transfer, ref SMP-7730412. Seedha Finance. |
| F2 | `deposit-slip-meezan-C-123.jpg` | C-123, Rs 500,000, cash, ref MZN-4471928. Seedha Finance. |
| F3 | `cash-receipt-urdu-B-111.jpg` | B-111, Rs 250,000, Rabia Khan. Seedha Finance. |
| F4 | `receipt-no-plot-number.png` | AI plot poochega. Jawab: `Plot A-110`. Phir Finance. |
| F5 | `Plot A-133 par 5000 late fee lagi hai, lekin maine December ki qist 5 Dec ko jama karwa di thi. Yeh ghalat hai, check karein.` | Late fee dispute. Bank aur reference khali. |
| F6 | `Dear Customer, PKR 250,000 received from KHALID via IBFT on 20-Dec-26. Ref: HBL99120. Remarks: plot A-110 Dec installment` | F4 ke baad bhejein: "possible duplicate" warning aani chahiye. |

## Recovery
| # | Bhejein | Nateeja |
|---|---|---|
| R1 | `Assalam o alaikum, main Zubair Ahmed, plot B-117. 25 December tak 6 lac jama karwa dunga, baqi agle mahine.` | B-117, 6 lac, 25 December. Seedha Recovery. |
| R2 | `Main Zubair Ahmed, plot B-117. Paise thore late hain, jald de dunga.` | AI raqam aur date poochega. Jawab: `6 lac, 28 December tak` |

## Customer Service
| # | Bhejein | Nateeja |
|---|---|---|
| C1 | `Block C ki street 4 mein 3 din se pani nahi aa raha, please jaldi theek karwa dein.` | Pani ki complaint. Seedha Customer Service. |

## Marketing & Leads
| # | Bhejein | Nateeja |
|---|---|---|
| M1 | `Salam, Facebook par aapka ad dekha. Block D mein 10 marla plot chahiye, budget 75 se 80 lac. Mera naam Imran Sheikh hai, number 0321-7654321` | Lead poori. Seedha Marketing. |
| M2 | `Mujhe 5 marla plot chahiye, budget 45 lac hai.` | AI naam aur number poochega. Jawab: `Mera naam Sana Tariq hai, number 0345-1122334` |

## File Transfer / Possession
| # | Bhejein | Nateeja |
|---|---|---|
| T1 | `Main Hamza Butt hoon, plot D-104 ka malik. Mujhe apne plot ka possession chahiye.` | Possession request. |
| T2 | `Plot A-101 ki file apne bhai ke naam transfer karwani hai. Main Muhammad Aslam, owner hoon.` | Transfer request. |

## Khaas tests
| # | Bhejein | Nateeja |
|---|---|---|
| X1 | `Maine plot A-133 ki qist 5 Dec ko di thi phir bhi late fee lag gayi. Aur hamari gali ki street light bhi 1 hafte se kharab hai.` | Ek message, do records: Finance aur Customer Service. |
| X2 | `Assalam o alaikum, kya haal hai?` | Koi record nahi. Sirf clerk ko "No record" mein dikhega. |
| X3 | `C-115 ki December qist 350,000 bhej di hai 17 Dec ko, mere account number 0102-0105894321 se bank transfer. Ref BAF-55621. CNIC 35202-1234567-1` | Masking: AI ke likhe hue details mein sirf `****4321`. Asli message mein poora number rehta hai. |
