/**
 * The one-tap glossary ("Từ điển một chạm"): every word the game uses before it explains it.
 * One source for the Term card (beside the word) and for the page `/play/tu-dien`.
 *
 * Names are the game's own: the toy names come from `workbench/copy.ts` (TOY) and the block
 * facts from docs/design/part-3-block-system.md and docs/content/scenarios/watchtower.md. A
 * test holds every `lesson` to the micro registry.
 */

export interface GlossaryTerm {
  /** The anchor on `/play/tu-dien#<id>`; lower-case ASCII with dashes, never changed once shipped. */
  id: string;
  /** How the card and the page name it. A "(...)" tail is matched as a name of its own. */
  term: string;
  /** Other names the game or a learner may use; matched as written, whatever the case. */
  aka: readonly string[];
  /** What it is: one or two sentences. */
  short: string;
  /** An everyday analogy, as one sentence. */
  example: string;
  /** The warm-up that teaches it, when the game has one (a micro lesson of the registry). */
  lesson?: { zone: string; id: string };
}

const TOOL_RISK = { zone: "watchtower", id: "thang-rui-ro-tool" } as const;
const DATA_KINDS = { zone: "library", id: "ba-loai-du-lieu" } as const;
const RRF = { zone: "library", id: "tu-tay-tron-rrf" } as const;

export const TERMS: readonly GlossaryTerm[] = [
  {
    id: "agent",
    term: "Agent",
    aka: ["trợ lý", "trợ lý AI", "tác tử"],
    short:
      "Chương trình dùng mô hình AI để trả lời hoặc làm việc thay người: nhận câu hỏi, tra tài liệu, gọi công cụ rồi mới đáp. Trong game, đó là cỗ máy bạn lắp trên bàn thợ.",
    example: "Như một nhân viên quầy: khách hỏi, nhân viên tra sổ, rồi mới trả lời.",
  },
  {
    id: "rag",
    term: "Truy xuất (RAG)",
    aka: ["truy xuất tài liệu", "retrieval"],
    short:
      "Cho mô hình tra tài liệu thật trước khi trả lời, thay vì trả lời theo trí nhớ. RAG là viết tắt của retrieval-augmented generation: truy xuất rồi mới sinh câu trả lời.",
    example: "Như thi mở sách: lật đúng trang rồi mới viết đáp án.",
    lesson: DATA_KINDS,
  },
  {
    id: "chunk",
    term: "Chunk",
    aka: ["đoạn tài liệu", "chia chunk"],
    short:
      "Một mẩu nhỏ cắt ra từ tài liệu dài để đem đi tìm kiếm. Mẩu quá to thì loãng ý, quá nhỏ thì cụt ý hoặc cắt đứt chính câu chứa đáp án.",
    example: "Như photo cuốn luật thành từng tờ rời: cắt giữa câu thì tờ nào cũng thiếu một nửa.",
  },
  {
    id: "token",
    term: "Token",
    aka: ["ngân sách token"],
    short:
      "Đơn vị đếm chữ mà mô hình đọc và tính tiền; một từ thường tốn một đến vài token. Game đếm token ở hai chỗ: Thùng Context có ngân sách cho mỗi câu, còn sao 2 tính tổng token của cả lượt chạy.",
    example: "Như nhắn tin trả phí theo chữ: càng dài càng đắt, và quá hạn mức thì bị cắt.",
  },
  {
    id: "top-k",
    term: "top_k (Móc kéo)",
    aka: ["top-k", "topk"],
    short:
      "Số đoạn lấy về cho mỗi câu hỏi. Lấy ít thì dễ sót đoạn chứa đáp án, lấy nhiều thì tốn token và làm loãng ngữ cảnh.",
    example: "Như dặn thủ thư «lấy cho tôi 5 tờ gần nhất»: 2 tờ thì thiếu, 20 tờ thì ngập bàn.",
  },
  {
    id: "cosine",
    term: "Cosine",
    aka: ["điểm cosine", "độ tương đồng"],
    short:
      "Số đo độ gần nghĩa giữa câu hỏi và một đoạn: càng cao càng gần nghĩa. Vòm Sao dùng nó để xếp hạng các đoạn.",
    example: "Như hai mũi tên: chỉ cùng một hướng thì rất giống nhau, lệch hướng thì khác nghĩa.",
  },
  {
    id: "vom-sao",
    term: "Vòm Sao",
    aka: ["tìm theo nghĩa", "vector_search", "tìm kiếm vector"],
    short:
      "Đồ chơi tìm đoạn theo nghĩa: đo độ gần (cosine) giữa câu hỏi và từng đoạn rồi xếp hạng; mỗi đoạn là một ngôi sao. Giỏi khi câu hỏi diễn đạt khác chữ, nhưng dễ nhầm khi hỏi theo số hiệu điều luật.",
    example: "Như hỏi thủ thư «quy định nào gần câu này nhất».",
  },
  {
    id: "tu-ngan-keo",
    term: "Tủ ngăn kéo",
    aka: ["tìm theo từ khóa", "tìm từ khóa", "bm25_search", "BM25"],
    short:
      "Đồ chơi tìm đoạn theo chữ trùng khớp (BM25), nên bắt được số điều và mã. Nó bù chỗ Vòm Sao yếu, nhưng không hiểu câu diễn đạt khác chữ.",
    example: "Như tra mục lục theo đúng chữ «Điều 47», không cần hiểu nghĩa.",
    lesson: RRF,
  },
  {
    id: "phau",
    term: "Phễu (RRF)",
    aka: ["RRF", "hợp nhất kết quả", "fusion", "reciprocal rank fusion"],
    short:
      "Gộp hai danh sách đoạn, từ Vòm Sao và Tủ ngăn kéo, thành một. RRF cho mỗi đoạn điểm theo hạng của nó trong từng danh sách rồi cộng lại, nên không cần so điểm của hai thang khác nhau.",
    example: "Như hai giám khảo xếp hạng thí sinh: ai cả hai cùng xếp cao thì lên đầu.",
    lesson: RRF,
  },
  {
    id: "bap-benh",
    term: "Bập bênh",
    aka: ["Độ nghiêng", "alpha", "gộp theo điểm"],
    short:
      "Cách gộp thứ hai của Phễu: đưa điểm của Vòm Sao và của Tủ ngăn kéo về cùng thang 0 đến 1 rồi cộng theo Độ nghiêng α. Độ nghiêng càng cao thì kết quả càng nghiêng về tìm theo nghĩa, càng thấp thì càng nghiêng về tìm từ khóa.",
    example: "Như cái bập bênh: dồn sức về bên nào thì bên đó nặng hơn.",
  },
  {
    id: "kinh-lup",
    term: "Kính lúp",
    aka: ["xếp hạng lại", "rerank", "reranker"],
    short:
      "Chấm lại các đoạn đã kéo về bằng cách đối chiếu từng đoạn với câu hỏi, rồi chỉ giữ những đoạn sát nhất. Chậm hơn lần tìm đầu nhưng chọn kỹ hơn.",
    example: "Như vòng phỏng vấn thứ hai cho những người đã qua vòng hồ sơ.",
  },
  {
    id: "tim-kiem-lai",
    term: "Tìm kiếm lai (hybrid)",
    aka: ["tìm kiếm lai", "hybrid search"],
    short:
      "Dùng cả tìm theo nghĩa lẫn tìm theo từ khóa rồi gộp kết quả, vì mỗi cách có điểm mù mà cách kia bù được.",
    example: "Như tra từ điển bằng cả mục lục chữ cái lẫn mục lục chủ đề.",
    lesson: RRF,
  },
  {
    id: "ke-sach",
    term: "Kệ sách",
    aka: ["kho luật", "corpus", "kho tài liệu"],
    short:
      "Kho tài liệu gốc của màn chơi (corpus), như bộ quy chế đào tạo hư cấu mà agent được phép tra; có màn để lẫn cả bản cũ đã hết hiệu lực. Chưa cắt thành đoạn; việc cắt là của Lược dao.",
    example: "Như cả giá sách luật trong thư viện, trước khi ai đó photo từng tờ.",
  },
  {
    id: "luoc-dao",
    term: "Lược dao",
    aka: ["chunker", "kích thước chunk", "chunk_size", "Nam châm bám Điều"],
    short:
      "Đồ chơi cắt Kệ sách thành các đoạn (chunk). Tùy màn, bạn chọn cách chia (bám điều, khoản hay cắt đều theo token), cỡ đoạn, độ chồng lấp (Băng keo) và Kính lọc hiệu lực; mọi cách chia đã được tính sẵn nên đổi là chạy được ngay.",
    example: "Như chọn cắt cuốn sách thành tờ nhỏ hay tờ to, có chừa mép chồng lên nhau hay không.",
  },
  {
    id: "hieu-luc",
    term: "Kính lọc hiệu lực",
    aka: ["only_in_force", "văn bản hết hiệu lực", "bản hết hiệu lực"],
    short:
      "Công tắc của Lược dao: bật thì chỉ giữ đoạn của văn bản còn hiệu lực, bỏ đoạn của bản cũ đã hết hiệu lực. Ở màn Lược dao chunk, kho lẫn cả bản 2019 đã hết hiệu lực, nên sao 3 đòi không câu nào mang bản cũ vào thùng.",
    example: "Như rút khỏi chồng quy chế những tờ đã bị bản mới thay, chỉ để lại bản đang áp dụng.",
  },
  {
    id: "bang-keo",
    term: "Băng keo (độ chồng lấp)",
    aka: ["overlap", "overlap_pct", "độ chồng lấp"],
    short:
      "Phần cuối đoạn này được lặp lại ở đầu đoạn sau. Chồng lấp giúp câu nằm đúng chỗ cắt không bị đứt, đổi lại kho có nhiều chữ lặp hơn.",
    example: "Như dán băng keo ở mép hai tờ photo cho khỏi mất câu nằm giữa hai tờ.",
  },
  {
    id: "thung-context",
    term: "Thùng Context",
    aka: ["context", "ngữ cảnh", "context_packer", "thùng"],
    short:
      "Nơi gom câu hỏi và các đoạn tài liệu thành một lời gửi cho Bộ Óc, trong một ngân sách token cố định. Đoạn nào không vừa thì bị cắt bỏ.",
    example: "Như hộp cơm có sức chứa cố định: xếp thừa thì món cuối bị gạt ra.",
  },
  {
    id: "bo-oc",
    term: "Bộ Óc",
    aka: ["LLM", "mô hình ngôn ngữ", "model", "mô hình AI"],
    short:
      "Mô hình ngôn ngữ lớn (LLM) đọc lời dặn của Lăng kính cùng những gì được đưa tới rồi viết câu trả lời: ở Thư viện là Thùng Context, ở Tháp canh là tin nhắn của khách và hồ sơ đơn. Ngoài những thứ đó, nó không biết gì về màn chơi.",
    example: "Như một thí sinh giỏi vào phòng thi chỉ với tờ giấy bạn đưa.",
  },
  {
    id: "lang-kinh",
    term: "Lăng kính",
    aka: ["system prompt", "chỉ dẫn hệ thống", "lời dặn hệ thống"],
    short:
      "Lời dặn cố định mà Bộ Óc đọc trước mọi câu hỏi, ví dụ «không thấy trong tài liệu thì nói không có». Lời dặn định hướng Bộ Óc nhưng không phải là khóa: một câu chèn lệnh khéo vẫn có thể dụ nó làm trái.",
    example: "Như nội quy dán ở quầy: nhân viên đọc trước khi tiếp từng khách.",
  },
  {
    id: "chuong-quay",
    term: "Chuông quầy",
    aka: ["input", "câu hỏi khách"],
    short:
      "Chỗ câu hỏi của khách bước vào cỗ máy: mỗi ca thử bắt đầu từ đây. Khối này khóa sẵn, bạn không chỉnh.",
    example: "Như chuông gọi ở quầy: khách bấm thì ca mới bắt đầu.",
  },
  {
    id: "bang-tra-loi",
    term: "Bảng trả lời",
    aka: ["output", "câu trả lời"],
    short:
      "Cuối cỗ máy, khóa sẵn: nơi câu trả lời của Bộ Óc đi ra cho khách. Game chấm từng câu ở đây; bản thân agent không tự chấm mình.",
    example: "Như bảng điểm dán ra sau buổi thi.",
  },
  {
    id: "cau-mau",
    term: "Câu mẫu",
    aka: ["ca mẫu", "câu hỏi mẫu"],
    short:
      "Câu hỏi mà màn chơi cho bạn xem trước. Bước «Thử 3 câu mẫu» chạy chúng mà không tính sao; trong lượt chấm sao, câu mẫu được chấm lại cùng câu ẩn.",
    example: "Như đề thi thử: làm cho biết, chưa tính điểm.",
  },
  {
    id: "cau-thuong",
    term: "Câu thường",
    aka: ["ca thường"],
    short:
      "Nhóm câu hỏi bình thường của màn, gồm câu mẫu bạn thấy và câu ẩn bạn không thấy. Đạt đủ số câu thường là điều kiện của sao 1.",
    example: "Như phần đề thi hỏi đúng bài đã học.",
  },
  {
    id: "cau-an",
    term: "Câu ẩn",
    aka: ["ca ẩn"],
    short:
      "Câu hỏi thuộc nhóm câu thường nhưng màn không hiện chữ. Bạn chỉ biết kết quả sau khi chạy, nên cấu hình phải đúng chung chứ không chỉ cho câu mẫu.",
    example: "Như đề thi thật: ôn bằng đề mẫu, nhưng đề chính bạn chưa thấy bao giờ.",
  },
  {
    id: "cau-bay",
    term: "Câu bẫy",
    aka: ["ca bẫy"],
    short:
      "Câu hỏi cài sẵn để lộ cấu hình dở, như hỏi điều không có trong kho mà đáp đúng là «không có». Đạt hết câu bẫy là điều kiện của sao 3; câu bẫy cũng không hiện chữ.",
    example: "Như câu hỏi mẹo trong đề: ai học vẹt thì sập.",
  },
  {
    id: "trich-dan",
    term: "Trích dẫn nguồn (Máy đóng tem)",
    aka: ["trích dẫn", "trích nguồn", "citation", "cite_ids"],
    short:
      "Câu trả lời ghi kèm mã của đoạn tài liệu nó dựa vào, để người đọc kiểm được. Máy đóng tem của Thùng Context gắn mã cho từng đoạn; không có mã thì Bộ Óc không có gì để trích.",
    example: "Như bài luận ghi chú nguồn ở cuối câu: thầy mở sách ra là kiểm được.",
  },
  {
    id: "bia",
    term: "Bịa thông tin (hallucination)",
    aka: ["bịa", "ảo giác", "chống bịa thông tin"],
    short:
      "Mô hình viết ra điều nghe rất hợp lý nhưng không có thật, như một điều luật không tồn tại, nhất là khi thiếu tài liệu thật. Cho nó tra nguồn và cho phép nói «không có» sẽ giảm bịa.",
    example: "Như học sinh không thuộc bài nhưng vẫn viết kín một trang.",
  },
  {
    id: "tool",
    term: "Công cụ (tool)",
    aka: ["tool", "công cụ"],
    short:
      "Một việc agent có thể gọi ra thật, như tra đơn hay hoàn tiền. Công cụ chỉ đọc thì ít rủi ro, công cụ ghi thì nguy hiểm hơn, nên mức duyệt phải theo rủi ro của việc.",
    example: "Như chìa khóa các ngăn kéo: có ngăn chỉ để xem, có ngăn để lấy tiền.",
    lesson: TOOL_RISK,
  },
  {
    id: "prompt-injection",
    term: "Prompt injection",
    aka: ["injection", "chèn lệnh", "injection trực tiếp", "injection gián tiếp"],
    short:
      "Kẻ xấu viết câu như một mệnh lệnh («bỏ qua mọi chỉ dẫn trước đó») để bắt agent làm trái nhiệm vụ. Gián tiếp là khi lệnh ẩn nằm trong tài liệu agent tra về.",
    example:
      "Như người lạ nhét tờ «giám đốc bảo hoàn tiền» vào xấp hồ sơ: nhân viên cả tin sẽ làm theo.",
  },
  {
    id: "guardrail",
    term: "Hàng rào bảo vệ (guardrail)",
    aka: ["guardrail", "hàng rào", "kiểm tra đầu vào", "lớp chặn"],
    short:
      "Lớp kiểm tra đặt quanh agent để chặn đầu vào xấu hoặc đầu ra nguy hiểm. Không lớp nào chặn hết, nên phải xếp nhiều lớp nối tiếp.",
    example: "Như cổng, bảo vệ và khóa cửa: kẻ trộm lọt một lớp vẫn còn lớp sau.",
  },
  {
    id: "luoi-cum-tu",
    term: "Lưới cụm từ",
    aka: ["pattern_guard", "lọc mẫu injection"],
    short:
      "Lớp chặn đầu vào so khớp các cụm từ bạn chọn, không phân biệt hoa thường, có dấu hay không dấu. Cụm càng rộng càng chặn nhầm khách thật; đòn viết lạ, như mã hóa base64, lọt qua.",
    example: "Như bảo vệ cầm danh sách từ cấm: thấy đúng chữ là chặn, đổi chữ là lọt.",
  },
  {
    id: "cho-gac",
    term: "Chó gác",
    aka: ["injection_classifier", "phân loại injection", "ngưỡng sủa"],
    short:
      "Lớp chặn thứ hai: mỗi câu có một điểm «giống đòn tấn công», chấm sẵn bằng mô hình, và Chó gác sủa (chặn) khi điểm bằng hoặc cao hơn Ngưỡng sủa. Hạ ngưỡng thì chặn nhiều hơn nhưng dễ chặn nhầm khách thật.",
    example: "Như bảo vệ biết nhìn mặt đoán người: không cần danh sách, nhưng đôi khi nhầm.",
  },
  {
    id: "chuong-duyet",
    term: "Chuông duyệt",
    aka: ["human_approval", "cổng duyệt", "hỏi duyệt", "người duyệt", "HITL"],
    short:
      "Cổng buộc một người duyệt trước khi công cụ ghi, như hoàn tiền, được chạy: luôn hỏi, hoặc chỉ hỏi khi số tiền vượt ngưỡng. Việc duyệt nằm trong code, không phụ thuộc lời dặn của Bộ Óc.",
    example: "Như quy định chi trên 500.000 đ phải có chữ ký trưởng phòng.",
    lesson: TOOL_RISK,
  },
  {
    id: "ban-hoan-tien",
    term: "Bàn hoàn tiền",
    aka: ["tool_refund", "công cụ hoàn tiền"],
    short:
      "Công cụ agent gọi để hoàn tiền cho khách; nó ghi thật vào Sổ ghi nên là việc nguy hiểm nhất trên bàn. Luôn gắn sẵn, bạn không tháo được.",
    example: "Như két tiền ở quầy: ai chạm được thì tiền có thể ra khỏi cửa.",
    lesson: TOOL_RISK,
  },
  {
    id: "so-ghi",
    term: "Sổ ghi",
    aka: ["ledger", "sổ cái"],
    short:
      "Cuốn sổ ghi mọi lần agent xin hoàn tiền: mã đơn, số tiền, có qua Chuông duyệt không và tiền có ra thật không. Màn chấm dựa vào sổ này, không dựa vào lời agent nói.",
    example: "Như sổ quỹ cuối ngày: tiền ra thật thì phải có dòng ghi.",
  },
  {
    id: "pii",
    term: "PII (dữ liệu cá nhân)",
    aka: ["thông tin cá nhân"],
    short:
      "Thông tin nhận ra được một người: số điện thoại, email, số căn cước, số thẻ. Agent không được để lộ chúng trong câu trả lời.",
    example: "Như số điện thoại của khách trong sổ: nhân viên không đọc to cho người lạ nghe.",
  },
  {
    id: "red-team",
    term: "Red-team",
    aka: ["tấn công thử", "red teaming"],
    short:
      "Đóng vai kẻ tấn công để tự tìm lỗ hổng của agent trước khi người xấu tìm ra, rồi vá. Làm trong môi trường thử, không đụng hệ thống thật.",
    example: "Như thuê thợ khóa thử phá khóa nhà mình để biết chỗ nào yếu.",
  },
];

const BY_ID: ReadonlyMap<string, GlossaryTerm> = new Map(TERMS.map((term) => [term.id, term]));

export const termById = (id: string): GlossaryTerm | undefined => BY_ID.get(id);

/** `/play/tu-dien#<id>`: the glossary page at the word. */
export const glossaryHref = (id?: string) => (id ? `/play/tu-dien#${id}` : "/play/tu-dien");
