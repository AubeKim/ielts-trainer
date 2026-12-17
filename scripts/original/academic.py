"""Original non-Cambridge paper for exercising the offline exam and mark scheme."""
from pathlib import Path
import sys,json,base64,io
from PIL import Image,ImageDraw,ImageFont
out=Path(sys.argv[1])/'ORIG-T1';out.mkdir(exist_ok=True,parents=True)
def write(kind,data):
    (out/(kind+'.json')).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
def opts(items):
    return [dict(key=chr(65+i),text=s) for i,s in enumerate(items)]
def question(n,answer,prompt='',choices=None):
    k=1 if n<=13 else 2 if n<=26 else 3
    d=dict(id=f'ORIG-T1-R-P{k}-Q{n:02}',n=n,page=k,keyPage=4,answers=answer if isinstance(answer,list) else [answer])
    if prompt:d['prompt']=prompt
    if choices:d['options']=opts(choices)
    return d
def group(kind,instructions,questions,**extra):return dict(kind=kind,instructions=instructions,questions=questions,**extra)
def paragraphs(s):return [x.strip().replace('\n',' ') for x in s.strip().split('\n\n')]
def diagram():
    # A cross-section, with numeric pointers tied to text fields in the natural tab order.
    scale=2
    im=Image.new('RGB',(1400,600),'white');d=ImageDraw.Draw(im)
    try: font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',30)
    except OSError:font=ImageFont.load_default(size=30)
    black='#19212a'
    def label(x,y,t):d.text((x*scale,y*scale),t,fill=black,font=font,anchor='mm')
    def line(*points,w=2):d.line([(x*scale,y*scale) for x,y in points],fill=black,width=w*scale)
    def box(x,y,r,b,colour):d.rectangle((x*2,y*2,r*2,b*2),fill=colour,outline=black,width=3)
    def pointer(x,y,a,b):line((x,y),(a,b),w=1);d.ellipse((2*a-5,2*b-5,2*a+5,2*b+5),fill=black)
    label(307,18,'Drying cabinet · cross-section')
    box(204,49,454,244,'#e1e4e6');box(218,63,440,231,'#ffffff')
    box(305,37,353,64,'#e1e4e6');box(317,28,341,72,'white')
    line((317,28),(317,68));line((341,28),(341,68))
    for y in [110,148,186]:
        box(238,y,419,y+6,'#dddddd')
        for x in range(248,412,18):line((x,y+1),(x+3,y+5),w=1)
        for x in range(245,410,26):
            d.ellipse((x*2,2*y-25,x*2+30,2*y-1),fill='#b2b6b9',outline=black,width=2)
    box(70,206,218,227,'#eceff2');box(73,186,197,205,'#f8f8f8')
    for x in range(78,193,11):line((x,188),(x+4,203),w=1)
    box(67,205,72,228,'#c7c7c7');line((68,206),(72,226))
    label(68,252,'Air enters');pointer(68,239,68,218)
    label(108,158,'8  .............');pointer(108,171,126,194)
    label(557,116,'9  .............');pointer(506,116,407,113)
    label(553,45,'10  .............');pointer(505,43,331,43)
    label(563,203,'Insulated wall');pointer(498,203,446,214)
    label(338,273,'Air moves upwards through the cabinet')
    b=io.BytesIO();im.save(b,format='PNG',optimize=True)
    return dict(type='image',src='data:image/png;base64,'+base64.b64encode(b.getvalue()).decode(),alt='Cross-section with arrows 8, 9 and 10 pointing to three parts of the drying system')
first=paragraphs("""
At the end of the summer fruit harvest in the valley of Maren, the price paid for pears can fall below the cost of the baskets used to carry them. Even a small bruise, invisible from a distance, is enough for a wholesaler to reject a pear. Such fruit used to be fed to cattle or left under the trees. Today, near the entrance to a number of orchards, a visitor will notice an unfamiliar object: a tall, rather ordinary-looking wooden cupboard with a low rectangular extension pointing towards the sun. Inside it, slices of pear are slowly losing water and acquiring a second commercial life.

Removing water from food is hardly an invention of the present century. For generations, farmers in the valley laid cut fruit on sheets on the ground. They turned the pieces at intervals and carried the sheets indoors at night. In almost cloudless weather the method was effective, but it required constant attention. Birds could carry off quite a respectable proportion of a crop. More seriously, dust often settled on the sticky surfaces and was difficult to remove. A sudden shower, even towards the end of the process, might undo several days’ work.

The cupboard was designed by a group of local carpenters and a visiting engineer. Rather than copying the powered dryers used in commercial factories, they began by asking a different question. What was the smallest change that would allow the farmers to leave their fruit unattended for an afternoon? Their first attempt was a shallow glass box in which the fruit was exposed directly to sunlight. The box kept the dust off, but droplets formed on the underside of the glass, and the fruit nearest the edges remained damp. A small hole in each corner did little to improve matters.

The designers eventually separated the collection of heat from the storage of fruit. In the present arrangement a low chamber projects from the foot of the cabinet. A sheet of glass covers the chamber, and immediately beneath the glass is a black metal plate. Sunlight warms this surface. Air comes in through a fine screen, travels under the plate and picks up heat before entering the main body of the cabinet. Here it rises through a series of removable mesh trays on which the fruit is spread. A short chimney in the roof allows the damp air to escape. Incoming air replaces it without any need for an electric fan.

The apparently simple task of deciding how wide to make the opening at the top took most of the second season of trials. When the opening was very narrow, the temperature rose impressively on the dial attached to the wall. The amount of water removed from the pears, however, was disappointing. There was so little movement of air that the space around each piece quickly became saturated. By making the opening a little larger, the team obtained a lower temperature but a higher rate of drying. A still wider opening allowed too much heat to escape. The optimum width depended partly on the height of the cabinet.

A separate difficulty arose when growers began using their own knives to prepare the fruit. The engineers had assumed that slices from the same pear would dry at much the same rate. In practice, what mattered most was thickness. A carpenter made a simple wooden guide that could be placed beside the knife, and this did more to improve the consistency of the product than any further adjustment to the cabinet. Even so, growers exchange the positions of the top and bottom trays halfway through a batch.

How do growers know when to stop? A laboratory technician visiting the cooperative brought an instrument for measuring moisture content. It was expensive and required careful cleaning. Instead of purchasing one, the cooperative used the technician’s readings to establish a relationship between the initial weight of a batch and its weight when it was ready. Growers now use scales of the sort already found in most kitchens. A sample is also sealed in a clear jar overnight. If condensation is visible the next morning, the batch is returned to the cabinet.

The financial results vary from orchard to orchard. A family that already owns a suitable saw may spend much less on construction than one that orders a finished cabinet. The most successful growers have agreed to supply a bakery in a nearby town, which uses dried pear in a winter loaf. Its owner cares more about receiving a regular quantity each month than about small differences in colour. This arrangement has given the cooperative a reason to maintain a shared reserve. Fruit that was once almost impossible to sell in August can now be delivered, in measured amounts, well into the following spring.
""")
g1=[
group('tfng','Do the following statements agree with the information given in the text?',[
 question(1,'TRUE','Wholesalers may refuse fruit even when the damage to it is hard to see.'),
 question(2,'FALSE','Farmers traditionally left their sheets of fruit outdoors overnight.'),
 question(3,'NOT GIVEN','The visiting engineer had previously designed equipment for commercial fruit factories.'),
 question(4,'FALSE','The fruit in the first glass box dried evenly.'),
 question(5,'TRUE','During one trial, a fall in the temperature inside the cabinet coincided with faster drying.')]),
group('sentence','Complete the sentences. Choose ONE WORD ONLY from the text for each answer.',[question(6,'thickness'),question(7,'guide')],maxWords=1,blocks=['The {{6}} of individual slices had a major effect on the time they needed to dry.','The carpenter supplied a wooden {{7}} to help farmers prepare the pears more uniformly.']),
group('diagram','Label the diagram. Choose ONE WORD ONLY from the text for each answer.',[question(8,'plate'),question(9,'trays'),question(10,'chimney')],maxWords=1,blocks=[diagram(),'8   Black metal {{8}}','9   Removable mesh {{9}}','10   Short {{10}}']),
group('short','Answer the questions. Choose NO MORE THAN TWO WORDS from the text for each answer.',[
 question(11,'scales','What everyday equipment is used to weigh the fruit?'),
 question(12,'condensation','What sign in a jar indicates that further drying is necessary?'),
 question(13,['bakery','a bakery'],'What kind of business has arranged to buy dried fruit on a regular basis?')],maxWords=2)
]
second=paragraphs("""
A   The date on which the first swallow of the year is seen in a district seems an admirably straightforward piece of information. Naturalists have been recording it in diaries for centuries, frequently alongside the dates on which trees came into leaf. Put enough diaries together, it is tempting to suppose, and the result will be a simple timetable of changes in the seasons. When a group of researchers began to assemble a collection of these records from villages along a stretch of coast, however, they noticed a curious pattern. The arrival dates in some villages had advanced dramatically over a single decade, while those in neighbouring ones had hardly changed at all.

B   The researchers initially suspected differences in the weather. A sheltered bay might attract insects early, and with them the birds that feed on them. Local weather measurements failed to account for much of the variation, so graduate student Nina Hart set about reconstructing the lives of the people who had written the diaries. One man, a schoolteacher, had been given charge of a small garden behind the school. His entries suddenly became more frequent. Another observer took up a post at a lighthouse and could now see passing flocks from his workplace. In each case, the apparent change in the behaviour of birds coincided with a change in the behaviour of the person watching them.

C   To appreciate the scale of the problem, imagine a bag containing a hundred counters, one of them red. You remove ten counters at random and I remove just one from an identical bag. Even though the proportion of red counters is the same in both bags, you have a much better chance of finding a red one. Likewise, a person who looks for birds every morning is more likely to encounter an unusually early individual than someone who goes for a walk on Sundays. The first sighting is an extreme value, and the likelihood of observing an extreme value generally rises with the number of observations. This principle holds even if every diary entry is entirely accurate.

D   One possible solution came from an unlikely source. In the 1920s a network of coastal signalling stations had required staff to complete a standard form at noon every day, including days when no birds were visible. These forms, located in the basement of a former customs office, covered only fourteen years, but several stations lay close to the homes of diarists. The researchers photographed each form, using a grey card to make faint marks easier to distinguish. Two assistants independently put the entries into a database. Whenever their readings differed, a third person examined the photograph. Finally, each record was assigned to a square on a map, using the original location of the station rather than its modern postal address.

E   The forms made it possible to test a different measure of arrival. For each station, the researchers calculated the date by which a quarter of all spring sightings had been recorded. Removing every other form, to imitate a less diligent observer, had little effect on that date. By contrast, the first reported sighting sometimes shifted by more than a week. Statistician Owen Bell cautioned that the new measure did not describe the movements of individual birds. A flock might stay in the area for several days and be counted repeatedly. What it captured, he argued, was the point at which swallows became a regular feature of the local landscape. For some purposes that was precisely the information required.

F   Many diaries, unfortunately, contain no explicit indication of how often the author went out. Hart proposed counting references to a much more conspicuous event: the daily departure of a brightly painted passenger ferry. The service ran to a fixed timetable for several decades, and anyone on the shore at the right hour could scarcely have missed it. In notebooks where the ferry and birds appeared on the same pages, the frequency of ferry entries provided a rough guide to time spent looking out to sea. The method was of little use farther inland, or after the ferry was replaced by a bridge. Nor could it distinguish between days spent watching and days on which the writer simply happened to be interested in boats.

G   The team has resisted calls to publish a single corrected date for every village. Instead, the public catalogue presents the original entry together with information about the observer and a range of dates consistent with the available evidence. A coastal museum has used the catalogue to design a walk that takes visitors to places from which early observations were made. Participants are often surprised to discover how little of the sea is visible from some of them today. New buildings, mature trees and changes in the line of the shore have all modified the view. For the researchers, the walk has served an unexpected purpose. Several visitors have supplied photographs of views that no longer exist, giving the team an additional way to assess what the diarists could have seen.
""")
headings=['A less sensitive way of measuring the season','An unexpected benefit from making research accessible','A routine duty that generated valuable evidence','How a familiar journey provided an indirect clue','A geographical puzzle in old records','A decline caused by changes in food supply','Changes in the opportunities to observe','An illustration of the effect of sample size','A proposal to replace all handwritten records']
roman='i ii iii iv v vi vii viii ix'.split()
g2=[
group('headings','Choose the correct heading for each paragraph from the list of headings below.',[question(i+14,k,'Paragraph '+chr(i+65)) for i,k in enumerate(['v','vii','viii','iii','i','iv','ii'])],options=[dict(key=k,text=v) for k,v in zip(roman,headings)],control='match'),
group('flow','Complete the flow-chart. Choose ONE WORD ONLY from the text for each answer.',[question(21,'card'),question(22,'database'),question(23,'photograph'),question(24,'map')],maxWords=1,blocks=[{'type':'title','text':'Processing the station records'},{'type':'flow','steps':['A grey {{21}} was used when taking pictures of the forms.','Two people entered the details separately into a {{22}}.','A third person checked the {{23}} in cases of disagreement.','The team identified the appropriate square on a {{24}} for each observation.']}]),
group('multiple','Choose TWO answers.',[question(25,'B'),question(26,'D')],prompt='Which TWO limitations of Hart’s ferry method are mentioned in the passage?',options=opts(['The time of the ferry’s departure was constantly changing.','It could only be applied to certain locations.','The ferry was difficult to recognise in poor weather.','An observer’s enthusiasm for boats could influence the result.','Only the lighthouse staff recorded the ferry’s departure.']))
]
third=paragraphs("""
A visitor to a museum of technology may be struck by how little of the work involved in making a new object is visible in the finished exhibit. A neatly proportioned chair, for instance, offers few clues to the succession of awkward models that preceded it. The label will probably name a designer and specify a year. It is unlikely to identify the person who pointed out that a particular joint could not be cut with the tools available, or the customer who discovered that the arms prevented the chair from being pushed under a table. Yet it is often in conversations prompted by just such difficulties that the most consequential design decisions are made.

One reason for this omission is that a working model is generally thought of as a preliminary version of the object that will eventually go on sale. Seen in this light, it makes sense to discard a rough model once a better one has taken its place. But a model can perform another function, which is almost entirely independent of its resemblance to the final product. It can act as a question addressed to a particular audience. The interesting issue, then, is not how far the model falls short of a finished article, but how successfully it elicits an informative response.

Consider a team asked to improve the layout of a small clinic. A detailed computer representation, complete with convincing shadows and furniture, might seem the obvious way to invite comment from the staff. During a workshop I attended, however, the discussion of just such a representation was dominated by the colour of the walls and the appearance of the reception desk. The staff assumed that the positions of the rooms had already been agreed. When presented on the following day with a set of roughly labelled cardboard boxes, the very same people began rearranging the rooms within minutes. One nurse demonstrated, by moving a box across the table, how a supply cupboard could be reached without crossing a busy corridor.

It would be easy to conclude that designers should always present their ideas in the crudest possible form. That would be to mistake an effective response to one question for a universal technique. Later in the clinic project, the staff needed to decide whether a patient sitting in the waiting area could see confidential information displayed on a screen. A full-size construction, with the screen at the intended height and the chairs in their proposed positions, was far more useful here than either a set of boxes or a drawing. The relevant property was the line of sight. A faithful reproduction of the texture of the floor would have added nothing to the exercise.

A second example comes from the development of a domestic appliance. An industrial designer, Leo Park, made two identical-looking handles, one hollow and the other filled with sand. Each was fitted in turn to an otherwise empty case. When volunteers lifted the cases, several described the heavier one as more trustworthy. This was an intriguing result, but Park was careful not to translate it directly into a recommendation to increase the weight of the appliance. The volunteers had lifted each case only once. Someone carrying it up a flight of stairs every evening might have expressed quite a different preference. The experiment had exposed a connection worth investigating, not established a rule for manufacture.

The temptation to treat a response as a decision is particularly strong when time is short. Managers can point to a successful demonstration as evidence that consultation has taken place. The people consulted may have understood the occasion quite differently. A colleague who studies public transport recalls a meeting at which passengers were shown a model of a new ticket machine. They were invited to choose between two arrangements of buttons. Several asked whether they would still be able to buy a ticket from a member of staff. Their question was recorded as being outside the scope of the meeting. It was, of course, a perfectly sensible response to the prospect of a new machine.

Such incidents have led some researchers to propose keeping a record of what a model was intended to test, who was invited to respond and which questions were set aside. The record need not be elaborate. A photograph of the model accompanied by a few sentences may be sufficient. What matters is that the purpose of the exercise remains recoverable when the participants have moved on. A future team can then judge whether an old conclusion is relevant to a new set of circumstances.

Museums cannot be expected to store every piece of cardboard that passes through a design office. There is a case, nevertheless, for preserving a few more of the exchanges that these objects provoke. An apparently clumsy model, displayed beside an account of a disagreement it helped to resolve, might tell visitors more about the intelligence involved in design than a whole row of gleaming products. It would also return to the story some of the people whose contribution is currently so difficult to see.
""")
g3=[
group('choice','Choose the correct answer.',[
question(27,'B','The writer mentions a chair to illustrate how',['a familiar product can become a valuable exhibit.','a finished object can conceal the contributions of several people.','the cost of manufacture determines which designs are successful.','a practical fault can be discovered only by a professional designer.']),
question(28,'C','What does the writer suggest is an important way of judging a model?',['how quickly it can be replaced','how closely it resembles an object on sale','how useful the reactions it produces are','how many people can use it without instruction']),
question(29,'A','Why did staff initially discuss the appearance of the clinic?',['They believed decisions about the layout had already been made.','They had been instructed to avoid moving any furniture.','They were unfamiliar with the existing building.','They disagreed about the location of the new clinic.']),
question(30,'D','What was the main purpose of the full-size construction?',['to select materials for the floor','to establish the number of chairs required','to establish whether a screen could be moved','to check what would be visible from a particular position'])]),
group('endings','Complete each sentence with the correct ending, A–F.',[
 question(31,'D','By moving a cardboard box, the nurse showed how to'),
 question(32,'A','Park’s experiment suggested that users might'),
 question(33,'F','The passengers wanted to know whether they could'),
 question(34,'B','Keeping a short record would allow another team to')],control='match',options=opts(['associate weight with reliability.','assess the relevance of previous findings.','produce a more accurate drawing.','avoid a route through a crowded space.','reduce the number of buttons on a machine.','continue a familiar way of purchasing tickets.'])),
group('ynng','Do the following statements agree with the views of the writer?',[
 question(35,'NO','A rough model is always preferable to a realistic one.'),
 question(36,'NOT GIVEN','Park tested the cases on equal numbers of men and women.'),
 question(37,'YES','The passengers raised a reasonable concern at the meeting.'),
 question(38,'NO','Museums should retain all the models created in design offices.')]),
group('summary','Complete the summary. Choose ONE WORD ONLY from the text for each answer.',[question(39,'photograph'),question(40,'disagreement')],maxWords=1,blocks=[{'type':'title','text':'Leaving a record'},'A {{39}} and a brief written account may be all that is needed to explain the purpose of a test. In a museum, describing a {{40}} that a model helped to settle could give visitors a better understanding of design.'])
]
reading=[dict(n=n,title=t,pages=[n],passage=p,groups=g) for n,(t,p,g) in enumerate([('A second season for the pear',first,g1),('The first swallow of spring',second,g2),('What is a model for?',third,g3)],1)]
for part in reading: print(part['title'],sum(len(p.split()) for p in part['passage']),'words')
write('reading',reading)
write('writing',[
dict(id='ORIG-T1-W-TASK1',n=1,pages=[1],prompt=['The tables below show how people travelled to a science park in 2005 and 2025, and how long their journeys took on average.','Summarise the information by selecting and reporting the main features, and make comparisons where relevant.',dict(type='title',text='Share of journeys to the science park (%)'),dict(type='table',headers=['Mode of travel','2005','2025'],rows=[['Car','62','34'],['Bus','18','22'],['Train','12','26'],['Bicycle','5','13'],['On foot','3','5']]),dict(type='title',text='Average journey time (minutes)'),dict(type='table',headers=['Mode of travel','2005','2025'],rows=[['Car','24','36'],['Bus','42','33'],['Train','38','26'],['Bicycle','23','21'],['On foot','14','16']])]),
dict(id='ORIG-T1-W-TASK2',n=2,pages=[2],prompt=['Some people think that public libraries should lend practical items, such as tools and musical instruments, as well as books. Others believe that libraries should spend their limited funds on reading materials alone.','Discuss both these views and give your own opinion.','Give reasons for your answer and include any relevant examples from your own knowledge or experience.'])])
